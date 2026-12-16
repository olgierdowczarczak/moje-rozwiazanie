import 'reflect-metadata';
import { Injectable } from '@nestjs/common';
import { describe, expect, it } from 'vitest';

class Dependency {}

@Injectable()
class Consumer {
  constructor(readonly dependency: Dependency) {}
}

describe('test compiler configuration', () => {
  it('emits constructor parameter metadata for injectable classes', () => {
    // Arrange
    const metadataKey = 'design:paramtypes';

    // Act
    const parameterTypes: unknown = Reflect.getMetadata(metadataKey, Consumer);

    // Assert
    expect(parameterTypes).toEqual([Dependency]);
  });
});
