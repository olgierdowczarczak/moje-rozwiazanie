---
name: tests-cover-edge-cases
description: Verification of each completed plan item by several methods, including edge cases. Use after implementing an item from plan.md, before marking it as done.
---

# Edge case testing

An item from `context/plan.md` is done only after both the success path and the edge cases have been tested.

## Steps

1. Before writing tests, list the cases for the item, based on the categories below and the requirements in `context/prd.md`.
2. Verify them by more than one method: unit tests, integration tests (Supertest, Testcontainers) and a manual run where the item can be run.
3. Record the cases as automated tests following the `tests-keep-aaa-structure` skill.
4. Report what was verified, the result, and what could not be verified.

## Case categories

- Input data: missing field, `null`, empty string, whitespace only, wrong type, unknown field, very long value, non-ASCII characters.
- Boundaries: minimum, maximum, one below and one above; empty list, duplicate list entries.
- Uniqueness and concurrency: the same email in different letter case, parallel requests, double submission, overlapping job runs.
- Legacy API: `201`, `400`, `403`, `409`, `5xx`, timeout, no connection, last permitted attempt.
- Database: missing related record, interrupted transaction, application restart during processing.
- Access and configuration: missing or invalid `x-api-key`, missing environment variable, invalid variable value.

Apply the categories relevant to the item. For items without logic, such as configuration, test failure scenarios, for example a clean installation and a start with missing configuration.

When a defect is found, first write a test that reproduces it, then fix it.
