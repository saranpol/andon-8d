# Andon 8D: privacy

Andon 8D is an Atlassian Forge app. It runs on Atlassian's infrastructure ("Runs on Atlassian"). It has no servers of its own and makes no calls outside your Atlassian site.

- **What it stores:** the 8D record you type (problem description, team member names and roles, causes, actions, dates). It is stored as a Jira issue property on the issue that holds the 8D, inside your own Jira site.
- **What it reads:** the Jira issues, projects and Confluence spaces the current user can already see. Every call runs with that user's own permissions.
- **What it writes:** the 8D issue property, comments on the issue when a discipline is completed, the Jira tasks you ask it to create, and the Confluence report page you ask it to publish.
- **Shared with:** nobody. The app sends no data to the developer or to any third party. The Rovo agent "8D Coach" runs inside Atlassian Rovo under Atlassian's own terms.
- **Deleting data:** uninstall the app, or delete the `andon8d` issue property with the Jira REST API. Reports and tasks you published stay in your site like any other page or issue.

Contact: open an issue at https://github.com/saranpol/andon-8d/issues
