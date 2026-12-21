# Short flat aliases. Namespaced targets in env.mk/db.mk are canonical;
# these keep everyday commands short.

.PHONY: setup up down down-v restart ps logs deploy migrate seed psql studio reset
setup: db-setup
up: db-up
down: db-down
down-v: db-down-v
restart: db-restart
ps: db-ps
logs: db-logs
deploy: db-deploy
migrate: db-deploy
seed: db-seed-master
psql: db-psql
studio: db-studio
reset: db-reset
