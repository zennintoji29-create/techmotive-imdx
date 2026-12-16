FROM node:22-alpine AS builder
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci
COPY backend/tsconfig.json ./
COPY backend/src ./src
RUN npm run build
RUN cp src/db/schema.sql dist/db/schema.sql

FROM node:22-alpine
WORKDIR /app
COPY backend/package*.json ./
RUN npm ci --omit=dev
COPY --from=builder /app/dist ./dist
COPY Track2_Fullstack_Frontend/graph.json /app/data/graph.json
ENV GRAPH_JSON_PATH=/app/data/graph.json
EXPOSE 3001
CMD ["node", "dist/server.js"]
