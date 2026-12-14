# Deployment hosting constraints

- Ikuyo runs on shared hosting with PHP 8.4 and limited disk space.
- Python is **not installed on the shared host**. Use PHP for migration and
  deployment data processing; do not add Python commands to host-side scripts.
- Keep the current single-copy rsync deployment. Do not introduce retained release
  artifact copies on the host without an explicit request.
- Short maintenance windows for database migrations are acceptable. Preserve the
  automatic deployment path for builds with no pending migrations, and the manual
  authorization gate for migrations and incomplete-deployment recovery.
- Do not add Python code anywhere in this repository, including tests. Use PHP
  for the deployment controller, migration helpers, and regression test runner.
- Run the deployment workflow with `php scripts/deploy/deploy.php`; do not wrap
  PHP commands in a Bash deployment controller.

# UI copy

- Make labels and actions clear on their own. If a control needs a sentence to
  explain its label, improve the label or the interaction.
- Omit helper text that repeats a label, describes an obvious action, or restates
  the selected value. Keep essential context, errors, and accessibility labels.
