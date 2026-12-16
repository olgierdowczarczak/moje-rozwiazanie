---
name: commits-follow-conventional-format
description: Conventional Commits message format for recruitment-api. Use before every git commit and when a commit message is changed.
---

# Conventional Commits

```
<type>(<scope>): <description>

[body]

[footer]
```

## Types

| Type | Use |
| --- | --- |
| `feat` | new feature |
| `fix` | bug fix |
| `test` | tests only |
| `docs` | documentation only |
| `refactor` | code change without a change in behaviour |
| `style` | formatting |
| `perf` | performance |
| `build` | dependencies, build configuration, Docker |
| `ci` | CI configuration |
| `chore` | other maintenance |

## Rules

- The scope is optional: `candidates`, `legacy-sync`, `database`, `config`, `common`, `docker`.
- The description is written in English, in the imperative mood, starting with a lowercase letter, without a trailing period. The first line does not exceed 72 characters.
- A body is added only when the reason for the change requires explanation.
- A breaking change is marked with `!` after the type or scope and a `BREAKING CHANGE:` footer.
- A test added together with a feature belongs to the `feat` or `fix` commit.
- Commit messages contain no `Co-Authored-By` lines and no mention of Claude.

Examples: `feat(candidates): add candidate creation endpoint`, `fix(legacy-sync): treat 409 response as synced`.

Run the `commits-run-quality-checks` skill before committing.
