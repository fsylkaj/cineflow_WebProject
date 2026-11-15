FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
# The optional embedded PostgreSQL is only for local development without Docker
RUN npm ci --omit=dev --omit=optional
COPY src ./src
USER node
EXPOSE 3001
CMD ["node", "src/index.js"]
