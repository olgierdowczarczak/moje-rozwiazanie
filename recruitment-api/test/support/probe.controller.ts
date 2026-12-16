import { Body, ConflictException, Controller, Get, Post } from '@nestjs/common';
import { IsEmail, IsNotEmpty, IsString } from 'class-validator';

export class ProbeRequest {
  @IsString()
  @IsNotEmpty()
  lastName: string;

  @IsEmail()
  email: string;
}

/** Stands in for application endpoints in tests of the common elements. */
@Controller('probe')
export class ProbeController {
  @Post()
  create(@Body() body: ProbeRequest) {
    return { received: body };
  }

  @Get('conflict')
  conflict(): never {
    throw new ConflictException('Resource already exists');
  }

  @Get('failure')
  failure(): never {
    throw new Error('Query failed for jan.kowalski@example.com');
  }
}
