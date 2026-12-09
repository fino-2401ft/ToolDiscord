FROM node:20-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY src ./src
COPY .env.example ./

# .env + credentials.json mount tu VPS (khong bake vao image)
ENV NODE_ENV=production

CMD ["node", "--no-deprecation", "src/index.js"]
