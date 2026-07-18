import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from './prisma.service';

// Transaction client passed to repository methods so a service can span several
// repositories in one transaction (e.g. meal + XP + quest, D9/D21). Repository
// write methods accept an optional `tx?: TxClient`.
export type TxClient = Prisma.TransactionClient;

// Services own transaction boundaries: `unitOfWork.run(tx => …)`. Repositories
// never open transactions themselves.
@Injectable()
export class UnitOfWork {
  constructor(private readonly prisma: PrismaService) {}

  run<T>(fn: (tx: TxClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(fn);
  }
}
