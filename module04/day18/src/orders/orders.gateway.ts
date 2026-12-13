import { OnEvent } from '@nestjs/event-emitter';
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import {
  ORDER_STATUS_CHANGED_EVENT,
  type OrderStatusChangedEvent,
} from '../common/events/domain-events';

@WebSocketGateway({ namespace: '/ws', cors: { origin: '*' } })
export class OrdersGateway {
  @WebSocketServer()
  server!: Server;

  @SubscribeMessage('joinOrder')
  async handleJoinOrder(
    @ConnectedSocket() client: Socket,
    @MessageBody() payload: { orderId: string },
  ): Promise<{ joined: string }> {
    const room = `order:${payload.orderId}`;
    await client.join(room);
    return { joined: room };
  }

  @OnEvent(ORDER_STATUS_CHANGED_EVENT)
  handleOrderStatusChanged(event: OrderStatusChangedEvent): void {
    if (!this.server) {
      return;
    }
    this.server.to(`order:${event.orderId}`).emit('order.status', {
      orderId: event.orderId,
      orderNumber: event.orderNumber,
      from: event.from,
      to: event.to,
      customerId: event.customerId,
    });
  }
}
