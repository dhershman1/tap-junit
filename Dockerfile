FROM node:24-alpine

# Build from this repo's source (production dependencies only), so the image matches the code
WORKDIR /tap-junit
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force
COPY bin ./bin
COPY src ./src

# Mount the project here, so relative -i/-o paths work as they do outside the container
WORKDIR /io
ENTRYPOINT [ "node", "/tap-junit/bin/tap-junit" ]
