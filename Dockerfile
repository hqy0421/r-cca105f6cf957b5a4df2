FROM node:22.18.0-bookworm-slim
WORKDIR /workspace
COPY . .
USER node
ENV PORT=4173
ENV HOST=0.0.0.0
EXPOSE 4173
CMD ["node", "server.mjs"]
