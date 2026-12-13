import { OnEvent } from '@nestjs/event-emitter';
import {
  ConnectedSocket,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import {
  PRODUCT_UPDATED_EVENT,
  type ProductUpdatedEvent,
} from '../common/events/domain-events';

@WebSocketGateway({ namespace: '/ws', cors: { origin: '*' } })
export class ProductsGateway {
  @WebSocketServer()
  server!: Server;

  @SubscribeMessage('joinInventoryRoom')
  async handleJoinInventoryRoom(
    @ConnectedSocket() client: Socket,
  ): Promise<{ joined: string }> {
    const room = 'staff:inventory';
    await client.join(room);
    return { joined: room };
  }

  @OnEvent(PRODUCT_UPDATED_EVENT)
  handleProductUpdated(event: ProductUpdatedEvent): void {
    if (!this.server) {
      return;
    }
    // Emit only to staff:inventory room, never broadcast globally to customers
    this.server.to('staff:inventory').emit('product.updated', event);
  }
}
