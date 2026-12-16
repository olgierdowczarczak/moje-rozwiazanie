---
name: tests-keep-aaa-structure
description: Arrange-Act-Assert structure for tests in recruitment-api. Use whenever a unit or integration test is added or changed.
---

# Arrange-Act-Assert test structure

Each test consists of three sections in this order, separated by a blank line and marked with a comment:

```ts
it('returns pending status when Legacy API times out', async () => {
  // Arrange
  legacyApi.respondWithTimeout();
  const payload = buildCandidatePayload();

  // Act
  const response = await request(app.getHttpServer())
    .post('/candidates')
    .set('x-api-key', apiKey)
    .send(payload);

  // Assert
  expect(response.status).toBe(201);
  expect(response.body.legacySyncStatus).toBe('pending');
});
```

## Rules

- A test verifies one behaviour and contains one Act section.
- No Act section follows Assert. A second scenario requires a separate test.
- Setup shared by several tests belongs in `beforeEach` or in data builder functions. Data that determines the result remains visible in Arrange.
- The `// Arrange` comment may be omitted when the whole setup is in `beforeEach`.
- The test name is written in English and describes the expected behaviour and the condition.
- Tests contain no conditional logic or loops. Data variants are expressed with `it.each`.
