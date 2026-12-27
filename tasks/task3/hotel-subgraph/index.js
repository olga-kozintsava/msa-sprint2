import { ApolloServer } from '@apollo/server';
import { startStandaloneServer } from '@apollo/server/standalone';
import { buildSubgraphSchema } from '@apollo/subgraph';
import gql from 'graphql-tag';

const PORT = Number(process.env.PORT || 4002);
const EXTERNAL_HOTEL_API_URL = (process.env.EXTERNAL_HOTEL_API_URL || '').trim();

const cache = new Map();

const fallbackHotels = {
  'hotel-1': { id: 'hotel-1', name: 'Hotelio Grand', city: 'Amsterdam', stars: 5 },
  'hotel-10': { id: 'hotel-10', name: 'Hotelio Canal View', city: 'Haarlem', stars: 4 },
};

async function fetchHotelById(id) {
  const key = String(id);
  if (cache.has(key)) return cache.get(key);

  let hotel = null;

  if (EXTERNAL_HOTEL_API_URL) {
    try {
      const url = `${EXTERNAL_HOTEL_API_URL.replace(/\/$/, '')}/hotels/${encodeURIComponent(key)}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        hotel = {
          id: String(data.id ?? key),
          name: String(data.name ?? `Hotel ${key}`),
          city: String(data.city ?? 'Unknown'),
          stars: Number.isFinite(Number(data.stars)) ? Math.round(Number(data.stars)) : 0,
        };
      }
    } catch (err) {
      console.warn(`[hotel-subgraph] External API fallback for id=${key}: ${err.message}`);
    }
  }

  if (!hotel) {
    hotel = fallbackHotels[key] || {
      id: key,
      name: `Hotel ${key}`,
      city: 'Unknown',
      stars: 0,
    };
  }

  cache.set(key, hotel);
  return hotel;
}

const typeDefs = gql`
  extend schema
    @link(url: "https://specs.apollo.dev/federation/v2.0", import: ["@key"])

  type Hotel @key(fields: "id") {
    id: ID!
    name: String
    city: String
    stars: Int
  }

  type Query {
    hotelsByIds(ids: [ID!]!): [Hotel]
  }
`;

const resolvers = {
  Hotel: {
    __resolveReference: async ({ id }) => fetchHotelById(id),
  },
  Query: {
    hotelsByIds: async (_, { ids }) => Promise.all(ids.map((id) => fetchHotelById(id))),
  },
};

const server = new ApolloServer({
  schema: buildSubgraphSchema({ typeDefs, resolvers }),
});

startStandaloneServer(server, {
  listen: { port: PORT },
  context: async ({ req }) => ({ req }),
}).then(() => {
  console.log(`✅ Hotel subgraph ready at http://localhost:${PORT}/`);
});
