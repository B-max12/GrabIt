# Contributing to Aurelis

Thank you for your interest in contributing to Aurelis!

## Code of Conduct

Aurelis is committed to providing a calm, welcoming, and productive environment. Please treat all contributors and users with dignity and respect.

## Guiding Principles

1. **Zero Telemetry**: Never introduce network calls that send user data, telemetry, analytics, or diagnostics to external servers.
2. **Local First**: Persistence belongs in local SQLite. State must remain completely functional offline.
3. **Design Excellence**: Follow the established token system. Avoid raw colors or haphazard Tailwind utilities; use curated tokens and accessible contrast.
4. **Code Quality**: Ensure all TypeScript types are strict, Vitest suites pass, and Cargo tests compile cleanly without warnings.

## Workflow

1. Fork or branch from `main`.
2. Make targeted, focused changes.
3. Run test suites:
   ```bash
   pnpm test
   pnpm typecheck
   pnpm build
   cd src-tauri && cargo test
   ```
4. Submit a clear pull request describing your improvements.
