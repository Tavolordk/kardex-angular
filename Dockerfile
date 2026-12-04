FROM node:22-bookworm-slim AS compilacion
WORKDIR /app
COPY package.json package-lock.json ./
COPY scripts/ scripts/
COPY public/ public/
RUN npm ci --no-audit --no-fund
COPY angular.json tsconfig.json tsconfig.app.json ./
COPY src/ src/
RUN npm run build -- --configuration production && test -s dist/kardex-policial/browser/index.html

FROM nginx:stable-alpine
COPY kardex-nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=compilacion /app/dist/kardex-policial/browser/ /usr/share/nginx/html/
RUN nginx -t
EXPOSE 4600
