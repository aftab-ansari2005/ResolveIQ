FROM node:22-bookworm-slim
WORKDIR /app/backend
COPY backend/package.json .
RUN npm install
COPY backend .
COPY datasets /app/datasets
RUN npm test
CMD ["npm","start"]
