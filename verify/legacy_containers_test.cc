// Drives move_legacy_container over real folders. argv[1] is a scratch folder,
// argv[2] one on another file system, for the move that has to copy.
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <string>

#include "legacy_containers.h"

namespace fs = std::filesystem;
using flutter_inappwebview_plugin::LegacyMove;
using flutter_inappwebview_plugin::move_legacy_container;

static int failures = 0;

static void expect(bool ok, const std::string& what) {
  if (!ok) {
    std::cerr << "FAIL: " << what << "\n";
    failures++;
  }
}

static void write(const fs::path& file, const std::string& text) {
  fs::create_directories(file.parent_path());
  std::ofstream(file) << text;
}

static std::string read(const fs::path& file) {
  std::ifstream in(file);
  return std::string(std::istreambuf_iterator<char>(in), {});
}

static LegacyMove move(const fs::path& legacy, const fs::path& root, const std::string& id,
                       std::string& error) {
  return move_legacy_container(legacy, root, id, error);
}

int main(int argc, char** argv) {
  if (argc != 3) return 2;
  const fs::path base = fs::path(argv[1]) / "legacy_containers";
  const fs::path other = fs::path(argv[2]) / "legacy_containers";
  fs::remove_all(base);
  fs::remove_all(other);

  {  // A container moves with what it holds; one not named stays.
    const auto legacy = base / "a/flutter_inappwebview/containers";
    const auto root = base / "a/flutter_inappwebview/app/containers";
    write(legacy / "ws-1/data/cookies.sqlite", "one");
    write(legacy / "ws-2/data/cookies.sqlite", "two");
    std::string error;
    expect(move(legacy, root, "ws-1", error) == LegacyMove::moved, "named container moves");
    expect(error.empty(), "a move reports no error: " + error);
    expect(read(root / "ws-1/data/cookies.sqlite") == "one", "moved data is intact");
    expect(!fs::exists(legacy / "ws-1"), "nothing of it is left behind");
    expect(read(legacy / "ws-2/data/cookies.sqlite") == "two", "a container not named stays");
    expect(move(legacy, root, "ws-1", error) == LegacyMove::none, "a second move finds nothing");
    expect(move(legacy, root, "ws-2", error) == LegacyMove::moved, "the other moves when named");
    expect(!fs::exists(legacy), "the shared folder goes once empty");
  }
  {  // The app's own copy wins and the old one is left alone.
    const auto legacy = base / "b/old";
    const auto root = base / "b/new";
    write(legacy / "ws-1/data/f", "old");
    write(root / "ws-1/data/f", "new");
    std::string error;
    expect(move(legacy, root, "ws-1", error) == LegacyMove::kept_both, "both kept");
    expect(read(root / "ws-1/data/f") == "new", "the app's copy is untouched");
    expect(read(legacy / "ws-1/data/f") == "old", "the old copy is untouched");
  }
  {  // An ID that is not one folder moves nothing.
    const auto legacy = base / "c/flutter_inappwebview/containers";
    const auto root = base / "c/flutter_inappwebview/app/containers";
    write(legacy / "ws-1/f", "x");
    write(base / "c/flutter_inappwebview/outside/f", "y");
    std::string error;
    for (const std::string id : {"..", ".", "", "../outside", "ws-1/f"}) {
      expect(move(legacy, root, id, error) == LegacyMove::none, "id '" + id + "' moves nothing");
    }
    expect(read(legacy / "ws-1/f") == "x", "the shared folder is untouched");
    expect(read(base / "c/flutter_inappwebview/outside/f") == "y", "what is beside it is untouched");
  }
  {  // A plain file under the ID is not a container.
    const auto legacy = base / "d/old";
    write(legacy / "ws-1", "file");
    std::string error;
    expect(move(legacy, base / "d/new", "ws-1", error) == LegacyMove::none, "a file is not moved");
  }
  {  // Across file systems the move copies, then removes the old copy.
    const auto legacy = base / "e/old";
    const auto root = other / "e/new";
    write(legacy / "ws-1/data/cookies.sqlite", "far");
    write(legacy / "ws-1/data/nested/deep/f", "deep");
    std::string error;
    expect(move(legacy, root, "ws-1", error) == LegacyMove::moved, "moves across file systems");
    expect(error.empty(), "the copy reports no error: " + error);
    expect(read(root / "ws-1/data/cookies.sqlite") == "far", "copied data is intact");
    expect(read(root / "ws-1/data/nested/deep/f") == "deep", "the copy is recursive");
    expect(!fs::exists(legacy / "ws-1"), "the old copy is removed");
  }

  fs::remove_all(base);
  fs::remove_all(other);
  if (failures == 0) std::cout << "legacy_containers: all passed\n";
  return failures == 0 ? 0 : 1;
}
