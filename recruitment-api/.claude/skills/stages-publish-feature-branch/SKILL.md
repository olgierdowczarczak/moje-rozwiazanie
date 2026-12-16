---
name: stages-publish-feature-branch
description: Publication of a completed plan stage on a feature branch with a pull request to development. Use after a stage from plan.md has been verified.
---

# Stage publication

## Preconditions

`stages-verify-against-context` and `commits-review-security-and-structure` have passed. If not, do not publish.

## Steps

1. Create the branch `feat/{stageName}`, where `stageName` is a short English name of the stage in camelCase, for example `feat/prepareEnvironment` or `feat/database`: `git switch -c feat/{stageName}`. Uncommitted changes move to the new branch.
2. Commit according to `commits-follow-conventional-format`.
3. Push: `git push -u origin feat/{stageName}`.
4. Create the pull request: `gh pr create --base development`. The title follows the Conventional Commits format. The description is written in English and states the scope of the stage, how it was verified and what was not verified.
5. Report the pull request link.

## Rules

- Completion of a stage authorises the commit, push and pull request. No separate request is needed.
- The pull request description contains no mention of Claude.
- Do not merge the pull request.
- Later corrections to the same stage are added to the same branch.
- Before starting the next stage, check that the previous pull request is merged. If it is, switch to `development` and run `git pull --ff-only`. If it is not, ask the user how to proceed.
