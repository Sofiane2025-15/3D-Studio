FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
RUN npm run build
# Render sets PORT env; server.js respects process.env.PORT
ENV NODE_ENV=production
EXPOSE 8080
CMD ["node", "server.js"]
