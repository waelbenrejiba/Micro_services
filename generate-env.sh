#!/bin/sh
[ -f .env ] && { echo ".env existe deja"; exit 1; }
umask 077
for v in JWT_SECRET DJANGO_SECRET_KEY DB_PASSWORD MEDECIN_CODE ADMIN_PASSWORD; do
  echo "$v=$(openssl rand -hex 32)"
done > .env
echo ".env cree"
