# One recipe for all four services. SERVICE picks which folder to copy.
FROM node:26-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
ARG SERVICE
COPY ${SERVICE}/ ./
ARG VERSION=dev
ENV APP_VERSION=${VERSION}
# 1000 is the "node" user. Kubernetes needs the number to check it isn't root.
USER 1000
EXPOSE 8000
CMD ["node", "index.js"]
