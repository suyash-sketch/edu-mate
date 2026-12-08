# EduMate

An AI-powered educational assessment platform that generates question papers from your study material using Bloom's Taxonomy.

### Demo
<video src="edumate_new_demo.mp4" controls width="100%"></video>

[![EduMate Demo](https://img.youtube.com/vi/yZfxlsSSA7Q/0.jpg)](https://www.youtube.com/watch?v=yZfxlsSSA7Q)

## Documentation

For detailed documentation, visit: [EduMate Docs](https://suyash-sketch-edu-mate-68.mintlify.app/introduction)


## Features

- **PDF Upload & Indexing** — Upload study material (PDFs) which are chunked and indexed into a vector database
- **AI-Powered Question Generation** — Generates MCQs aligned to Bloom's Taxonomy levels (Remember, Understand, Apply, Analyze, Evaluate, Create)
- **User Authentication** — Signup, login, and password reset with JWT-based auth
- **Assessment History** — Save and revisit previously generated assessments
- **Export** — Download generated question papers as PDF or DOCX

## Tech Stack

**Backend:** FastAPI · Python · Google Gemini · LangChain · Qdrant (Vector DB) · Redis + RQ (Job Queue) · PostgreSQL · JWT Auth

**Frontend:** React · Vite · Tailwind CSS

## Getting Started

### Prerequisites

- Python 3.12
- uv package manager
- Node.js 18+
- PostgreSQL
- Redis
- Qdrant

### Backend

### Start Containers

```bash
mkdir ~/postgresdb ~/qdrant ~/valkey

cd ~/postgresdb

inside docker-compose.yml:

services:
  db:
    image: postgres:18
    container_name: postgres-dev
    restart: unless-stopped
    environment:
      POSTGRES_USER: edumate_user
      POSTGRES_PASSWORD: edumate_pass
      POSTGRES_DB: edumate
    ports:
      - "5432:5432"
    volumes:
      - ./postgres_data:/var/lib/postgresql

docker compose up -d

cd ~/qdrant

inside docker-compose.yml:

services:
  qdrant:
    image: qdrant/qdrant:latest
    container_name: qdrant
    ports:
      - "6333:6333" # REST + WebUI
      - "6334:6334" #gRPC
    volumes:
      - ./qdrant_data:/qdrant/storage
    restart: unless-stopped


docker compose up -d

cd ~/valkey

inside docker-compose.yml:

services:
  valkey:
    image: valkey/valkey:latest
    container_name: valkey
    restart: unless-stopped
    ports:
      - "6379:6379"
    volumes:
      - ./valkey_data:/data

docker compose up -d
```

```bash
# Connect to the PostgreSQL database
docker exec -it postgres-dev psql -U edumate_user -d edumate
```

```bash path=null start=null
# Install the Dependencies and Activate a virtual environment
cd backend
uv sync
source .venv/bin/activate

# Set up environment variables
cp .env.example .env
# Add your GEMINI_API_KEY and database credentials to .env

# Initialize the database
cd backend/app/db
python database.py

# Start the server
uv run uvicorn main:app --reload --port 8000
```

### Frontend

```bash path=null start=null
cd frontend
npm install
npm run dev
```


### Start llama cpp servers

```bash

# run the qwen embedding model  

llama serve \
  -hf Qwen/Qwen3-Embedding-0.6B-GGUF:Q8_0 \
  --embeddings \
  --pooling last \
  --device CUDA0 \
  -ngl 20 \
  -c 4096 \
  -np 1 \
  -t 6 \
  -tb 6 \
  -b 512 \
  -ub 256 \
  --port 8081

# run the gemma-4 reasoning model

cd ~/miniproject/llama-cpp-turboquant
./build/bin/llama-server \
  -m "/run/media/suyashk13/New Volume/gemma-unified/gemma-4-E4B-it-qat-UD-Q4_K_XL.gguf" \
  --device CUDA0 \
  -ngl 50 \
  -fa on \
  -c 32786 \
  -np 1 \
  --cache-type-k q8_0 \
  --cache-type-v turbo4 \
  --jinja \
  --host 127.0.0.1 \
  --port 8080
```