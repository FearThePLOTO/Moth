import json
from pathlib import Path

from moth.desktop import MothApi
from moth.workspace import MAX_RECENT, RecentWorkspaces


def _api(tmp_path) -> MothApi:
    return MothApi(tmp_path / "config" / "workspaces.json")


def test_remember_puts_newest_first_and_dedupes(tmp_path):
    store = RecentWorkspaces(tmp_path / "recent.json")
    first = tmp_path / "first"
    second = tmp_path / "second"
    first.mkdir()
    second.mkdir()

    entries = store.remember(first)
    assert [entry["name"] for entry in entries] == ["first"]

    entries = store.remember(second)
    assert [entry["name"] for entry in entries] == ["second", "first"]

    entries = store.remember(first)
    assert [entry["name"] for entry in entries] == ["first", "second"]
    assert len(entries) == 2


def test_registry_caps_entries(tmp_path):
    store = RecentWorkspaces(tmp_path / "recent.json")
    for index in range(MAX_RECENT + 2):
        folder = tmp_path / f"ws{index}"
        folder.mkdir()
        store.remember(folder)

    entries = store.load()

    assert len(entries) == MAX_RECENT
    assert entries[0]["name"] == f"ws{MAX_RECENT + 1}"


def test_registry_survives_corrupt_and_malformed_files(tmp_path):
    path = tmp_path / "recent.json"
    store = RecentWorkspaces(path)

    path.write_text("{not json", encoding="utf-8")
    assert store.load() == []

    path.write_text(
        json.dumps(
            {
                "recent": [
                    None,
                    {"path": ""},
                    {"path": "/one", "lastOpened": "soon"},
                    {"path": "/one", "again": True},
                    {"path": "/two", "name": "custom", "lastOpened": 7},
                ]
            }
        ),
        encoding="utf-8",
    )

    assert store.load() == [
        {"path": "/two", "name": "custom", "lastOpened": 7},
        {"path": "/one", "name": "one", "lastOpened": 0},
    ]


def test_forget_removes_one_entry(tmp_path):
    store = RecentWorkspaces(tmp_path / "recent.json")
    for name in ("a", "b"):
        (tmp_path / name).mkdir()
        store.remember(tmp_path / name)

    entries = store.forget(tmp_path / "a")

    assert [entry["name"] for entry in entries] == ["b"]
    assert [entry["name"] for entry in store.load()] == ["b"]


def test_open_workspace_scans_and_records(tmp_path):
    root = tmp_path / "proj"
    root.mkdir()
    (root / "src").mkdir()
    (root / "main.asm").write_text("        li $v0, 1\n", encoding="utf-8")
    api = _api(tmp_path)

    result = json.loads(api.openWorkspace(str(root)))

    assert result["path"] == str(root)
    assert result["name"] == "proj"
    assert [entry["relative"] for entry in result["files"]] == ["main.asm"]
    assert result["folders"] == ["src"]
    recent = json.loads(api.recentWorkspaces())["recent"]
    assert [entry["path"] for entry in recent] == [str(root.resolve())]
    assert json.loads(api.forgetWorkspace(str(root)))["recent"] == []


def test_scan_workspace_lists_empty_folders_without_touching_recents(tmp_path):
    root = tmp_path / "proj"
    (root / "src" / "empty").mkdir(parents=True)
    (root / "src" / "util.asm").write_text("", encoding="utf-8")
    (root / "node_modules").mkdir()
    api = _api(tmp_path)

    result = json.loads(api.scanWorkspace(str(root)))

    assert result["folders"] == ["src", "src/empty"]
    assert [entry["relative"] for entry in result["files"]] == ["src/util.asm"]
    assert json.loads(api.recentWorkspaces())["recent"] == []


def test_open_workspace_rejects_files_and_missing_folders(tmp_path):
    file = tmp_path / "one.asm"
    file.write_text("", encoding="utf-8")
    api = _api(tmp_path)

    for path in (str(file), str(tmp_path / "missing")):
        result = json.loads(api.openWorkspace(path))
        assert result["cancelled"] is True
        assert "error" in result

    assert json.loads(api.recentWorkspaces())["recent"] == []


def test_open_folder_dialog_remembers_workspace(tmp_path, monkeypatch):
    root = tmp_path / "proj"
    root.mkdir()
    (root / "main.asm").write_text("", encoding="utf-8")
    api = _api(tmp_path)
    api._window = object()
    monkeypatch.setattr(api, "_show_dialog", lambda *args, **kwargs: (str(root),))

    result = json.loads(api.openFolder())

    assert result["path"] == str(root)
    recent = json.loads(api.recentWorkspaces())["recent"]
    assert [entry["name"] for entry in recent] == ["proj"]


def test_file_operations_round_trip(tmp_path):
    api = _api(tmp_path)
    folder = tmp_path / "ws"

    assert json.loads(api.createFolder(str(folder)))["name"] == "ws"
    file = folder / "new.asm"
    assert json.loads(api.createFile(str(file)))["name"] == "new.asm"
    assert file.read_text(encoding="utf-8") == ""

    assert not json.loads(api.writeFile(str(file), "        li $v0, 1\n")).get("cancelled")
    assert json.loads(api.readFile(str(file)))["content"] == "        li $v0, 1\n"

    renamed = json.loads(api.renamePath(str(file), "main.asm"))
    assert renamed["path"] == str(folder / "main.asm")
    assert not file.exists()
    assert (folder / "main.asm").read_text(encoding="utf-8") == "        li $v0, 1\n"

    assert json.loads(api.deletePath(str(folder / "main.asm")))["deleted"] is True
    assert not (folder / "main.asm").exists()


def test_create_file_refuses_existing(tmp_path):
    api = _api(tmp_path)
    file = tmp_path / "keep.asm"
    file.write_text("keep me", encoding="utf-8")

    result = json.loads(api.createFile(str(file)))

    assert result["cancelled"] is True
    assert "error" in result
    assert file.read_text(encoding="utf-8") == "keep me"


def test_rename_refuses_existing_and_bad_names(tmp_path):
    api = _api(tmp_path)
    source = tmp_path / "src.asm"
    source.write_text("", encoding="utf-8")
    (tmp_path / "taken.asm").write_text("", encoding="utf-8")

    for name in ("taken.asm", "", "..", "nested/name.asm"):
        result = json.loads(api.renamePath(str(source), name))
        assert result["cancelled"] is True, name
        assert "error" in result, name

    assert source.exists()


def test_delete_folder_removes_tree(tmp_path):
    api = _api(tmp_path)
    folder = tmp_path / "ws"
    (folder / "nested").mkdir(parents=True)
    (folder / "nested" / "main.asm").write_text("", encoding="utf-8")

    assert json.loads(api.deletePath(str(folder)))["deleted"] is True

    assert not folder.exists()


def test_missing_paths_report_errors(tmp_path):
    api = _api(tmp_path)
    missing = tmp_path / "missing"

    for result in (
        json.loads(api.readFile(str(missing))),
        json.loads(api.createFolder(str(missing / "sub"))),
        json.loads(api.deletePath(str(missing))),
    ):
        assert result["cancelled"] is True
        assert "error" in result


def test_workspace_file_opens_its_folder_under_the_file_name(tmp_path):
    root = tmp_path / "proj"
    root.mkdir()
    (root / "main.asm").write_text("        li $v0, 10\n", encoding="utf-8")
    workspace_file = tmp_path / "Course Work.moth-workspace"
    workspace_file.write_text(json.dumps({"version": 1, "folder": str(root)}), encoding="utf-8")
    api = _api(tmp_path)

    result = json.loads(api.openWorkspace(str(workspace_file)))

    assert result["path"] == str(root.resolve())
    assert result["name"] == "Course Work"
    assert result["workspacePath"] == str(workspace_file)
    assert [entry["relative"] for entry in result["files"]] == ["main.asm"]
    recent = json.loads(api.recentWorkspaces())["recent"]
    assert [entry["path"] for entry in recent] == [str(workspace_file.resolve())]
    assert recent[0]["name"] == "Course Work"


def test_scan_workspace_accepts_a_workspace_file_without_recording_it(tmp_path):
    root = tmp_path / "proj"
    root.mkdir()
    workspace_file = tmp_path / "saved.moth-workspace"
    workspace_file.write_text(json.dumps({"folder": str(root)}), encoding="utf-8")
    api = _api(tmp_path)

    result = json.loads(api.scanWorkspace(str(workspace_file)))

    assert result["name"] == "saved"
    assert result["path"] == str(root.resolve())
    assert json.loads(api.recentWorkspaces())["recent"] == []


def test_rename_workspace_file_updates_the_recent_list(tmp_path):
    root = tmp_path / "proj"
    root.mkdir()
    workspace_file = tmp_path / "draft.moth-workspace"
    workspace_file.write_text(json.dumps({"folder": str(root)}), encoding="utf-8")
    api = _api(tmp_path)
    api.openWorkspace(str(workspace_file))

    result = json.loads(api.renameWorkspace(str(workspace_file), "Algorithms"))

    assert result["name"] == "Algorithms"
    assert Path(result["path"]).name == "Algorithms.moth-workspace"
    assert not workspace_file.exists()
    assert [entry["name"] for entry in result["recent"]] == ["Algorithms"]
    assert [entry["path"] for entry in json.loads(api.recentWorkspaces())["recent"]] == [
        result["path"]
    ]


def test_workspace_file_with_a_missing_folder_is_rejected(tmp_path):
    workspace_file = tmp_path / "broken.moth-workspace"
    workspace_file.write_text(json.dumps({"folder": str(tmp_path / "gone")}), encoding="utf-8")
    api = _api(tmp_path)

    result = json.loads(api.openWorkspace(str(workspace_file)))

    assert result["cancelled"] is True
    assert "missing" in result["error"]
    assert json.loads(api.recentWorkspaces())["recent"] == []
