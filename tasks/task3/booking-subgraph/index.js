import { ApolloServer } from '@apollo/server';
import { startStandaloneServer } from '@apollo/server/standalone';
import { buildSubgraphSchema } from '@apollo/subgraph';
import gql from 'graphql-tag';
import grpc from '@grpc/grpc-js';
import protoLoader from '@grpc/proto-loader';
import pg from 'pg';


const PORT = Number(process.env.PORT || 4001);
const GRPC_ADDR = process.env.BOOKING_GRPC_ADDR || 'booking-service:9090';
const PROTO_PATH = process.env.BOOKING_PROTO_PATH || '/app/booking.proto';

const pgPool = process.env.DATABASE_URL
  ? new pg.Pool({ connectionString: process.env.DATABASE_URL })
  : null;

let grpcClient = null;
try {
  const packageDef = protoLoader.loadSync(PROTO_PATH, {
    keepCase: true,
    longs: String,
    enums: String,
    defaults: true,
    oneofs: true,
  });
  const proto = grpc.loadPackageDefinition(packageDef).booking;
  grpcClient = new proto.BookingService(GRPC_ADDR, grpc.credentials.createInsecure());
} catch {
  grpcClient = null;
}

const fallbackBookings = [
  {
    id: 'b-101',
    userId: 'user-1',
    hotelId: 'hotel-10',
    promoCode: 'HOTELIO15',
    discountPercent: 15,
  },
  {
    id: 'b-202',
    userId: 'user-2',
    hotelId: 'hotel-1',
    promoCode: null,
    discountPercent: 0,
  },
];

const typeDefs = gql`
  extend schema
    @link(url: "https://specs.apollo.dev/federation/v2.0", import: ["@key", "@external"])

  type Booking @key(fields: "id") {
    id: ID!
    userId: String!
    hotelId: String!
    promoCode: String
    discountPercent: Int
    hotel: Hotel
  }

  extend type Hotel @key(fields: "id") {
    id: ID! @external
  }

  type Query {
    bookingsByUser(userId: String!): [Booking]
  }
`;

function assertBookingAccess(req, targetUserId) {
  const headers = req?.headers || {};
  const callerUserId = headers['x-user-id'] ? String(headers['x-user-id']).trim() : '';
  const role = headers['x-user-role'] ? String(headers['x-user-role']).trim().toUpperCase() : 'USER';

  if (!callerUserId) {
    console.warn(`[ACL] DENIED UNAUTHENTICATED targetUserId=${targetUserId}`);
    throw new GraphQLError('Missing x-user-id header', {
      extensions: { code: 'UNAUTHENTICATED', http: { status: 401 } },
    });
  }

  if (role !== 'ADMIN' && callerUserId !== String(targetUserId)) {
    console.warn(`[ACL] DENIED FORBIDDEN caller=${callerUserId} role=${role} targetUserId=${targetUserId}`);
    throw new GraphQLError('Access denied: you can only view your own bookings', {
      extensions: { code: 'FORBIDDEN', http: { status: 403 } },
    });
  }

  console.info(`[ACL] ALLOWED caller=${callerUserId} role=${role} targetUserId=${targetUserId}`);
}

async function fetchBookingsFromGrpc(userId) {
  if (!grpcClient) return null;
  return new Promise((resolve, reject) => {
    grpcClient.ListBookings({ user_id: String(userId) }, (err, resp) => {
      if (err) return reject(err);
      const list = (resp?.bookings || []).map((b) => ({
        id: String(b.id),
        userId: String(b.user_id),
        hotelId: String(b.hotel_id),
        promoCode: b.promo_code || null,
        discountPercent: Math.round(Number(b.discount_percent ?? 0)),
      }));
      resolve(list);
    });
  });
}

async function fetchBookingsFromDb(userId) {
  if (!pgPool) return null;
  const { rows } = await pgPool.query(
    `SELECT id, user_id, hotel_id, promo_code, discount_percent
     FROM bookings
     WHERE user_id = $1
     ORDER BY created_at DESC`,
    [String(userId)]
  );
  return rows.map((r) => ({
    id: String(r.id),
    userId: String(r.user_id),
    hotelId: String(r.hotel_id),
    promoCode: r.promo_code || null,
    discountPercent: Math.round(Number(r.discount_percent ?? 0)),
  }));
}

const resolvers = {
  Query: {
    bookingsByUser: async (_, { userId }, { req }) => {
      assertBookingAccess(req, userId);

      try {
        const fromGrpc = await fetchBookingsFromGrpc(userId);
        if (fromGrpc !== null) return fromGrpc;
      } catch (err) {
        console.warn(`[booking-subgraph] gRPC fallback for userId=${userId}: ${err.message}`);
      }

      try {
        const fromDb = await fetchBookingsFromDb(userId);
        if (fromDb !== null) return fromDb;
      } catch (err) {
        console.warn(`[booking-subgraph] DB fallback for userId=${userId}: ${err.message}`);
      }

      return fallbackBookings.filter((b) => b.userId === String(userId));
    },
  },
  Booking: {
    promoCode: (booking, _, { req }) => {
      assertBookingAccess(req, booking.userId);
      return booking.promoCode;
    },
    discountPercent: (booking, _, { req }) => {
      assertBookingAccess(req, booking.userId);
      return booking.discountPercent;
    },
    hotel: (booking) => ({ __typename: 'Hotel', id: booking.hotelId }),
  },
};

const server = new ApolloServer({
  schema: buildSubgraphSchema({ typeDefs, resolvers }),
});

startStandaloneServer(server, {
  listen: { port: PORT },
  context: async ({ req }) => ({ req }),
}).then(() => {
  console.log(`✅ Booking subgraph ready at http://localhost:${PORT}/`);
});