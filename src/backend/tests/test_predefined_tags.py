import os
import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock

os.environ.setdefault("SQLALCHEMY_DATABASE_URL", "sqlite://")

from repository.sql.models.database import ensure_predefined_user_tags, predefined_global_tag_names
from repository.sql.models.models import TagModel, UserTagLink


class PredefinedTagsTests(unittest.TestCase):
    def test_missing_defaults_are_created_and_linked(self):
        db = MagicMock()
        db.exec.return_value.first.side_effect = [SimpleNamespace(id=7)] + [None] * 5
        db.exec.return_value.all.return_value = []
        db.get.return_value = None

        def assign_id():
            for call in db.add.call_args_list:
                item = call.args[0]
                if isinstance(item, TagModel) and item.id is None:
                    item.id = len(db.add.call_args_list)

        db.flush.side_effect = assign_id
        ensure_predefined_user_tags(db, 7)
        tags = [call.args[0] for call in db.add.call_args_list if isinstance(call.args[0], TagModel)]
        links = [call.args[0] for call in db.add.call_args_list if isinstance(call.args[0], UserTagLink)]
        self.assertEqual([tag.name_pt for tag in tags], [tag["name_pt"] for tag in predefined_global_tag_names])
        self.assertEqual(len(links), 5)
        self.assertTrue(all(tag.is_global and not tag.is_uc for tag in tags))
        self.assertTrue(all(link.user_id == 7 and not link.is_custom for link in links))
        db.commit.assert_not_called()

    def test_existing_defaults_including_old_sso_tags_are_not_duplicated(self):
        db = MagicMock()
        db.exec.return_value.first.return_value = SimpleNamespace(id=7)
        db.exec.return_value.all.return_value = [
            (SimpleNamespace(is_custom=False), SimpleNamespace(**definition, is_uc=False, is_global=False))
            for definition in predefined_global_tag_names
        ]
        ensure_predefined_user_tags(db, 7)
        db.add.assert_not_called()
        db.get.assert_not_called()

    def test_missing_links_reuse_existing_global_tags(self):
        db = MagicMock()
        tags = [SimpleNamespace(id=index + 1, **definition) for index, definition in enumerate(predefined_global_tag_names)]
        db.exec.return_value.first.side_effect = [SimpleNamespace(id=7)] + tags
        db.exec.return_value.all.return_value = []
        db.get.return_value = None
        ensure_predefined_user_tags(db, 7)
        links = [call.args[0] for call in db.add.call_args_list]
        self.assertEqual([link.tag_id for link in links], [1, 2, 3, 4, 5])
        self.assertTrue(all(isinstance(link, UserTagLink) for link in links))

    def test_custom_and_uc_names_do_not_replace_defaults(self):
        db = MagicMock()
        db.exec.return_value.first.side_effect = [SimpleNamespace(id=7)] + [SimpleNamespace(id=i) for i in range(1, 6)]
        db.exec.return_value.all.return_value = [
            (SimpleNamespace(is_custom=True), SimpleNamespace(name_pt="Estudo", name_en="Study", is_uc=False)),
            (SimpleNamespace(is_custom=False), SimpleNamespace(name_pt="Aula", name_en="Class", is_uc=True)),
        ]
        db.get.return_value = None
        ensure_predefined_user_tags(db, 7)
        self.assertEqual(db.add.call_count, 5)

    def test_unknown_user_is_rejected(self):
        db = MagicMock()
        db.exec.return_value.first.return_value = None
        with self.assertRaises(ValueError):
            ensure_predefined_user_tags(db, 7)
        db.add.assert_not_called()


if __name__ == "__main__":
    unittest.main()
