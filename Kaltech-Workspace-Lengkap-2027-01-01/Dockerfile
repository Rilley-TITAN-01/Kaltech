FROM node:24-alpine

WORKDIR /app

COPY package.json ./
COPY config.js db.js sheets.js server.js reports.js report-presentation.js report-workbook.js report-xlsx.js ./
COPY public ./public

RUN mkdir -p data

ENV NODE_ENV=production
ENV PORT=3210

EXPOSE 3210

CMD ["node", "server.js"]
