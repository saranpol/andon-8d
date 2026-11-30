#!/bin/sh
# Build the Custom UI and deploy the app. Usage: ./deploy.sh [environment]
set -e
ENV=${1:-development}
(cd static/app && npm run build)
forge deploy --non-interactive -e "$ENV"
