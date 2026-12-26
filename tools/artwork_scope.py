"""Manifest-derived publication and QA scopes, shared by both entry points."""
from pathlib import PurePosixPath

ENV_GROUPS = {
    "mobile-ice": ("environment/floes-tall.png", "environment/berg-tall.png"),
    "wide-ice": ("environment/floes-wide.png", "environment/berg-wide.png"),
    "breakup-badges": ("environment/breakup.png", "ui/achievement-badges.png"),
}
IMAGE_EXTENSIONS = {".png", ".gif", ".jpg", ".jpeg", ".webp", ".svg", ".apng"}


def roles_for(manifest):
    return {p.split("/")[1].removesuffix("-a.png") for p in manifest["sheets"]
            if p.startswith("characters/") and p.endswith("-a.png")}


def role_paths(role):
    return {f"characters/{role}-{s}.png" for s in "ab"}


def moved_away(before, after):
    """Final sheets of a role that left as a whole pair, byte for byte, for another role.

    Both arguments map asset paths to Git blob IDs. A deleted or half-moved pair,
    or one whose bytes changed, is not returned and stays an error.
    """
    moved = set()
    for path in before:
        if not path.startswith("assets/characters/") or not path.endswith("-a.png"):
            continue
        pair = {path, path[:-6] + "-b.png"}
        kept = {blob for name, blob in after.items() if name.startswith("assets/characters/")}
        if pair <= set(before) and not pair & set(after) and {before[p] for p in pair} <= kept:
            moved |= pair
    return moved


def evidence_prefixes(roles, sheets):
    prefixes = {f"validation/{role}/" for role in roles}
    if {"lead", "project-manager"} <= set(roles):
        prefixes.add("validation/role-identity/")
    for group, members in ENV_GROUPS.items():
        if set(members).intersection(sheets):
            prefixes.add(f"validation/{group}/")
    prefixes.update(f"validation/{p.split('/')[0]}/" for p in sheets)
    return prefixes


def safe_relative(path):
    p = PurePosixPath(path)
    return (not p.is_absolute() and p.as_posix() == path and
            ".." not in p.parts and "\\" not in path and
            all(part not in ("", ".") for part in p.parts))


def publication_scope(manifest, roles, sheets):
    roles, sheets = set(roles), set(sheets)
    if not roles <= roles_for(manifest):
        raise ValueError("Unknown canonical character role")
    if any(p not in manifest["sheets"] or p.startswith("characters/") for p in sheets):
        raise ValueError("Unknown non-character sheet; use --role for character pairs")
    if not roles and not sheets:
        raise ValueError("Declare at least one --role or --sheet")
    required = {f"candidates/{p}" for p in sheets}
    for role in roles:
        required.update(f"candidates/{p}" for p in role_paths(role))
    prefixes = evidence_prefixes(roles, sheets)
    exact = {"validation/role-identity.md"} if {"lead", "project-manager"} <= roles else set()
    return required, prefixes, exact


def allowed_publication_path(path, required, prefixes, exact):
    if not safe_relative(path):
        return False
    if path in required or path in exact:
        return True
    p = PurePosixPath(path)
    return p.suffix.lower() in {".png", ".gif", ".jpg", ".jpeg", ".json", ".md", ".txt"} and any(path.startswith(prefix) for prefix in prefixes)

    
def allowed_existing_path(path, required, prefixes, exact):
    # Historical in-scope review/build scripts and logs may be preserved,
    # but never added or replaced by the binary publisher.
    return (allowed_publication_path(path, required, prefixes, exact) or
            (safe_relative(path) and PurePosixPath(path).suffix.lower() in {".py", ".log"}
             and any(path.startswith(prefix) for prefix in prefixes)))


def changed_sheet_scope(manifest, changed, manual=()):
    """Return canonical non-character/asset paths and explicit coverage errors.

    Candidate character pairs are handled by the role pipeline. All other
    canonical PNGs, including final character assets, are checked here.
    """
    targets, errors = set(), []
    sheets = manifest["sheets"]
    for name in manual:
        if name not in sheets or name.startswith("characters/"):
            raise ValueError("Manual --sheet must name a canonical non-character sheet")
        targets.add(f"candidates/{name}")
    if changed is None:
        return targets, errors
    for path in sorted(changed):
        folder, _, relative = path.partition("/")
        if folder in {"assets", "candidates"} and relative in sheets:
            if folder == "assets" or not relative.startswith("characters/"):
                targets.add(path)
                if folder == "assets" and relative.startswith("characters/"):
                    role = relative.split("/")[1].removesuffix(".png")[:-2]
                    targets.update(f"assets/{p}" for p in role_paths(role) if p in sheets)
        elif folder in {"assets", "candidates"}:
            if path not in {"candidates/README.md", "candidates/manifest.json"} and PurePosixPath(path).name != ".gitkeep":
                errors.append(f"Uncovered or noncanonical artwork change: {path}")
        elif folder == "references" and PurePosixPath(path).suffix.lower() in IMAGE_EXTENSIONS:
            errors.append(f"Immutable reference artwork change: {path}")
    # Evidence-only PRs must not pass merely because they target a non-character group.
    for group, members in ENV_GROUPS.items():
        members = set(members).intersection(sheets)
        if members and any(p.startswith(f"validation/{group}/") for p in changed):
            related = {f"{folder}/{p}" for folder in ("assets", "candidates") for p in members}
            if not related.intersection(changed):
                errors.append(f"{group}: Evidence-only submission: no related artwork PNG changed in this PR")
                targets.update(f"candidates/{p}" for p in members)
    for category in ("environment", "ui"):
        if any(p.startswith(f"validation/{category}/") for p in changed):
            related = {f"{folder}/{p}" for folder in ("assets", "candidates") for p in sheets if p.startswith(category + "/")}
            if not related.intersection(changed):
                errors.append(f"{category}: Evidence-only submission: no related artwork PNG changed in this PR")
    return targets, errors
