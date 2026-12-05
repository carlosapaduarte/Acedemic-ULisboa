import os
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock

os.environ.setdefault("SQLALCHEMY_DATABASE_URL", "sqlite://")

from fastapi import HTTPException
from router.commons.common import delete_user_tag, update_user_tag


class TagProtectionTests(unittest.TestCase):
    def database(self, custom=False, uc=False):
        db = MagicMock()
        db.exec.return_value.first.return_value = SimpleNamespace(is_custom=custom)
        db.get.return_value = SimpleNamespace(
            is_uc=uc, name_pt="Autocuidado", name_en="Self-care", color="#32CD32"
        )
        return db

    def test_predefined_tag_cannot_be_deleted(self):
        db = self.database()
        with self.assertRaises(HTTPException) as error:
            delete_user_tag(1, 7, db)
        self.assertEqual(error.exception.status_code, 403)
        db.delete.assert_not_called()
        db.commit.assert_not_called()

    def test_custom_tag_can_still_be_deleted(self):
        db = self.database(custom=True)
        delete_user_tag(1, 7, db)
        db.delete.assert_called_once()
        db.commit.assert_called_once()

    def test_predefined_name_cannot_be_changed_in_either_locale(self):
        for pt, en in (("Changed", "Self-care"), ("Autocuidado", "Changed")):
            db = self.database()
            with self.assertRaises(HTTPException) as error:
                update_user_tag(1, SimpleNamespace(name_pt=pt, name_en=en, color=None), 7, db)
            self.assertEqual(error.exception.status_code, 403)
            db.add.assert_not_called()
            db.commit.assert_not_called()

    def test_missing_link_is_not_deletable(self):
        db = self.database()
        db.exec.return_value.first.return_value = None
        with self.assertRaises(HTTPException) as error:
            delete_user_tag(1, 7, db)
        self.assertEqual(error.exception.status_code, 404)
        db.delete.assert_not_called()


if __name__ == "__main__":
    unittest.main()
