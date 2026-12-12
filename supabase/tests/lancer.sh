#!/usr/bin/env bash
# Teste les migrations et les droits sur un Postgres local, dans une base jetable.
# Adresse du serveur : variable PGURL (par défaut, le Postgres local de l'utilisateur courant).
set -euo pipefail
cd "$(dirname "$0")"
racine="${PGURL:-postgres:///postgres}"
base="anecdotes_test_$$"
psql "$racine" -qc "create database $base"
trap 'psql "$racine" -qc "drop database if exists $base with (force)"' EXIT
url="${racine%/*}/$base"
psql "$url" -q -v ON_ERROR_STOP=1 -f socle-local.sql
for migration in ../migrations/*.sql; do psql "$url" -q -v ON_ERROR_STOP=1 -f "$migration"; done
psql "$url" -q -v ON_ERROR_STOP=1 -f droits.sql
