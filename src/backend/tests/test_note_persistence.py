import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

os.environ.setdefault("SQLALCHEMY_DATABASE_URL", "sqlite://")

from sqlmodel import Session, create_engine, select
from repository.sql.models.models import STFileModel
from repository.sql.study_tracker import repo_sql
from router.study_tracker.dtos.output_dtos import FileOutputDto
from exception import NotFoundException


class NotePersistenceTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.engine = create_engine(
            "sqlite:///" + str(Path(self.directory.name) / "notes.db")
        )
        STFileModel.__table__.create(self.engine)
        with Session(self.engine) as db:
            note = STFileModel(name="Lecture", text="", file_type="txt", user_id=7)
            db.add(note)
            db.commit()
            db.refresh(note)
            self.note_id = note.id
        self.repo = repo_sql.StudyTrackerSqlRepo()
        self.engine_patch = patch.object(repo_sql, "engine", self.engine)
        self.engine_patch.start()

    def tearDown(self):
        self.engine_patch.stop()
        self.engine.dispose()
        self.directory.cleanup()

    def test_formatted_content_survives_new_database_connection_and_response_mapping(self):
        html = "<h1>Lecture</h1><p><strong>Bold</strong> and <em>italic</em></p><ul><li>Item</li></ul>"
        self.repo.update_file(7, self.note_id, new_content=html)
        self.engine.dispose()
        # The read uses a fresh session/connection, with no browser cache.
        files = self.repo.get_root_files(7)
        response = FileOutputDto.from_files(files)
        self.assertEqual(response[0].text, html)
        with Session(self.engine) as db:
            stored = db.exec(select(STFileModel).where(STFileModel.id == self.note_id)).one()
            self.assertEqual(stored.text, html)

    def test_empty_note_is_persisted(self):
        self.repo.update_file(7, self.note_id, new_content="<p>Text</p>")
        self.repo.update_file(7, self.note_id, new_content="")
        self.assertEqual(self.repo.get_root_files(7)[0].text, "")

    def test_other_account_cannot_read_or_update_note(self):
        with self.assertRaises(NotFoundException):
            self.repo.update_file(8, self.note_id, new_content="Different account")
        self.assertEqual(self.repo.get_root_files(8), [])


if __name__ == "__main__":
    unittest.main()
