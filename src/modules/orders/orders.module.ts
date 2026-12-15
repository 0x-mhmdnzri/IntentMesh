import { Module } from '@nestjs/common';
import { ChainService } from '../../chain/chain.service.js';
import { CreateOrder } from './application/create-order.js';
import { CancelOrder } from './application/cancel-order.js';
import { OrderChain, OrderQueries, OrderStore } from './application/ports.js';
import { PostgresOrders } from './infrastructure/postgres-orders.js';
import { OrdersController } from './presentation/orders.controller.js';

@Module({
  controllers: [OrdersController],
  providers: [
    CreateOrder,
    CancelOrder,
    PostgresOrders,
    { provide: OrderStore, useExisting: PostgresOrders },
    { provide: OrderQueries, useExisting: PostgresOrders },
    { provide: OrderChain, useExisting: ChainService },
  ],
})
export class OrdersModule {}
