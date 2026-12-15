# The Hedron

The Hedron is an independent, local-first application for managing a physical Magic: The Gathering collection. It imports ManaBox inventory, tracks individual printings and copies, and links deck lists to available stock.

## Features

- **Collection.** Preview and confirm CSV imports, export inventory, and record manual additions and removals. Search by card text and filter by format, colour identity, mana value, printing, language or finish. The collection view groups printings by card and uses server-side pagination.
- **Decks.** Build or import decks, inspect composition and format rules, allocate physical copies and save versioned snapshots. [Deck manual](DECKS.md)
- **Wants.** Maintain independent shopping lists and derive missing cards from decks and inventory. The app estimates EUR costs where prices are available. [Wants manual](WANTS.md)

## Architecture and data

The React and TypeScript frontend is built with Vite and served alongside the FastAPI backend. SQLAlchemy stores inventory, decks, preferences and cached catalogue metadata in SQLite. [Alembic migrations](backend/migrations/versions/) version the schema.

[Scryfall](https://scryfall.com/docs/api) provides printing metadata, image URLs and indicative prices. The application stores metadata locally. Eligible prices refresh in background batches, with completed batches retained if a later request fails. Images still require network access.

The backup tools archive local data and verify the archive using extraction, checksums and SQLite integrity checks. The [backup guide](BACKUPS.md) covers scheduling and recovery.

## Run on Windows

Install Python 3.11 or later and Node.js 22.12 or later. From the repository directory in PowerShell, run:

```powershell
.\install.ps1
.\start.ps1
```

Open `http://127.0.0.1:8000`. After installation, `start.bat` is also available. By default, the database lives in `data/`. To use another local directory, copy [the environment template](.env.example) to `.env` and set `MTG_DATA_DIR`.

## Validation and scope

The project includes backend tests, frontend component tests and Playwright browser tests. The [validation guide](VALIDATION.md) documents the test commands and isolated fixtures. The application is designed for one local user. A local language-model assistant is a planned extension.

Developed by Pablo Avilés Pérez.
