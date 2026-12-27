import { ApolloServer } from '@apollo/server';
import { startStandaloneServer } from '@apollo/server/standalone';
import { ApolloGateway, IntrospectAndCompose, RemoteGraphQLDataSource } from '@apollo/gateway';

const PORT = Number(process.env.PORT || 4000);

class BffForwardDataSource extends RemoteGraphQLDataSource {
  willSendRequest({ request, context }) {
    const headers = context?.req?.headers || {};
    for (const name of ['x-user-id', 'x-user-role', 'authorization']) {
      if (headers[name]) {
        request.http.headers.set(name, String(headers[name]));
      }
    }
  }
}

const gateway = new ApolloGateway({
  supergraphSdl: new IntrospectAndCompose({
    subgraphs: [
      { name: 'booking', url: process.env.BOOKING_SUBGRAPH_URL || 'http://booking-subgraph:4001' },
      { name: 'hotel', url: process.env.HOTEL_SUBGRAPH_URL || 'http://hotel-subgraph:4002' },
    ],
  }),
  buildService: ({ url }) => new BffForwardDataSource({ url }),
});

const server = new ApolloServer({ gateway, subscriptions: false });

startStandaloneServer(server, {
  listen: { port: PORT },
  context: async ({ req }) => ({ req }),
}).then(({ url }) => {
  console.log(`🚀 Gateway ready at ${url}`);
});