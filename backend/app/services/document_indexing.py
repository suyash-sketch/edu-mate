import os
import re
import sys
import glob
from pathlib import Path
import argparse

from dotenv import load_dotenv
from langchain_openai import OpenAIEmbeddings
from langchain_community.document_loaders import PyPDFLoader
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_qdrant import QdrantVectorStore
from collections import Counter
from langchain_ollama import OllamaEmbeddings
from pypdf import PdfReader
from rq import get_current_job

load_dotenv()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")

def find_pdfs(inputs):
    if isinstance(inputs, (str, Path)):
        inputs = [str(inputs)]
    pdfs = []
    for s in inputs:
        p = Path(s).expanduser()
        if p.is_dir():
            pdfs.extend(sorted(p.glob("*.pdf")))
        elif "*" in s or "?" in s:
            for m in glob.glob(s):
                mp = Path(m)
                if mp.is_file() and mp.suffix.lower() == '.pdf':
                    pdfs.append(mp)
        elif p.is_file() and p.suffix.lower() == '.pdf':
            pdfs.append(p)
        else:
            print(f'Skipping not found / not-pdf: {s}', file=sys.stderr)
        
    #deduplicating 
    seen = set()
    out = []

    for p in pdfs:
        rp = p.resolve()
        if rp not in seen:
            seen.add(rp)
            out.append(rp)
    return out

def _display_filename(path):
    name = Path(path).name
    if len(name) > 33 and name[32] == '_' and all(char in '0123456789abcdef' for char in name[:32].lower()):
        return name[33:]
    return name

# Function for reading the pdf bookmarks along with the page boundaries
def extract_chapters(pdf_path):
    reader = PdfReader(str(pdf_path))
    chapters = []

    for item in reader.outline or []: # reader.outline -> Reads the bookmark structure
        if isinstance(item, list):
            continue

        page_index = reader.get_destination_page_number(item) # Gets the actual zero-based PDF page index

        if page_index is not None and page_index >= 0:
            chapters.append({
                "chapter_title": item.title.strip(), # item.title -> Gets the bookmark name
                "start_page": page_index,
            })

    chapters.sort(key=lambda chapter: chapter["start_page"])

    for i, chapter in enumerate(chapters):
        chapter["end_page"] = (
            chapters[i + 1]["start_page"]
            if i + 1 < len(chapters)
            else len(reader.pages)
        )

    return chapters

# Read chapter names and printed page ranges
def extract_toc_chapters(pdf_path):
    reader = PdfReader(str(pdf_path))
    entries = []

    # Search the first 15 pages for a contents table
    pattern = re.compile(
        r"^\s*(\d{1,2})\s+(.+?)\s+(\d+)\s*[-]\s*(\d+)\s*$"
    )

    for page in reader.pages[:15]:
        text = page.extract_text() or ""

        for line in text.splitlines():
            match = pattern.match(line)

            if match:
                number, title, start, end = match.groups()
                entries.append({
                    "number": int(number),
                    "chapter_title": title.strip(),
                    "printed_start": int(start),
                    "printed_end": int(end),
                })

    if not entries:
        return []

    return entries

# Convert printed page numbers to PDF indices
def map_toc_to_pdf(pdf_path, entries):
    if not entries:
        return []

    reader = PdfReader(str(pdf_path))
    first = entries[0]

    title_pattern = r"\s+".join(
        re.escape(word) for word in first["chapter_title"].split()
    )

    heading_pattern = re.compile(
        rf"^\s*{first['number']}\s*\.\s*{title_pattern}\b",
        re.IGNORECASE | re.MULTILINE,
    )

    offset = None

    # Find the first chapter's actual opening page
    for pdf_index, page in enumerate(reader.pages[:30]):
        text = page.extract_text() or ""

        if heading_pattern.search(text):
            offset = pdf_index - first["printed_start"]
            break

    if offset is None:
        return []

    chapters = []

    for entry in entries:
        start = entry["printed_start"] + offset
        end = entry["printed_end"] + offset + 1

        if not 0 <= start < end <= len(reader.pages):
            return []

        chapters.append({
            "chapter_title": entry["chapter_title"],
            "start_page": start,
            "end_page": end,
        })

    return chapters

# Identify which chapter owns a page
def find_page_chapter(page_number: int, chapters: list[dict]):
    for chapter in chapters:
        if chapter["start_page"] <= page_number < chapter["end_page"]:
            return chapter["chapter_title"]

    return None

# Choose the detection method
def detect_chapters(pdf_path):
    entries = extract_toc_chapters(pdf_path)

    # Cover bookmarks can be misleading, so check against the TOC.
    if len(entries) >= 2:
        chapters = map_toc_to_pdf(pdf_path, entries)

        if chapters:
            return chapters

    return extract_chapters(pdf_path)

# PDF containing one module
def load_all(pdfs, module_mapping=None, total_pages=None, report_page=None):
    docs = []
    pages_processed = 0

    for pdf in pdfs:
        assigned_module = (module_mapping or {}).get(str(pdf))

        if assigned_module:
            chapters = []
        else:
            chapters = detect_chapters(pdf)

        # Fallback for PDFs without detected chapters
        fallback_title = Path(_display_filename(pdf)).stem

        try:
            print("Loading", pdf)
            loader = PyPDFLoader(str(pdf))
            loaded_count = 0

            for d in loader.lazy_load():
                d.metadata = d.metadata or {}
                d.metadata["source"] = str(pdf)
                page_number = d.metadata["page"]

                if assigned_module:
                    d.metadata["chapter_title"] = assigned_module

                elif chapters:
                    chapter_title = find_page_chapter(
                        page_number, chapters
                    )

                    if chapter_title:
                        d.metadata["chapter_title"] = chapter_title

                else:
                    # When no chapter boundaries are detected, assign the title to every page
                    d.metadata["chapter_title"] = fallback_title

                docs.append(d)
                loaded_count += 1
                pages_processed += 1

                if report_page:
                    report_page(
                        pages_processed,
                        total_pages,
                        _display_filename(pdf),
                    )

            if not loaded_count:
                raise ValueError(f"No pages could be loaded from {pdf}.")

        except Exception as e:
            raise RuntimeError(f"Error loading {pdf}") from e

    return docs, pages_processed


def chunk(doc_path, collection_name: str, module_mapping: dict[str, str] | None = None,):

    job = get_current_job()

    def report_progress(stage, **details):
        if job is None:
            return
        progress = {"stage": stage, **details}
        job.meta["progress"] = progress
        job.save_meta()

    pdf_paths = find_pdfs(doc_path)
    if not pdf_paths:
        raise ValueError("No PDFs found.")

    page_counts = []
    try:
        for pdf in pdf_paths:
            page_counts.append(len(PdfReader(str(pdf)).pages))
        total_pages = sum(page_counts)
    except Exception:
        # Without page totals, keep the page counter truthful and let the UI
        # show an indeterminate indicator instead of inventing a percentage.
        total_pages = None
    report_progress("reading_pages", pages_processed=0, total_pages=total_pages, percentage=0 if total_pages else None, current_file=None)

    def report_page(pages_processed, page_total, current_file):
        report_progress(
            "reading_pages",
            pages_processed=pages_processed,
            total_pages=page_total,
            percentage=round(pages_processed * 100 / page_total) if page_total else None,
            current_file=current_file,
        )

    normalized_mapping = {
        str(Path(path).resolve()): name.strip()
        for path, name in (module_mapping or {}).items()
        if name.strip()
    }

    docs, pages_processed = load_all(
        pdf_paths,
        module_mapping=normalized_mapping,
        total_pages=total_pages,
        report_page=report_page,
    )
    print(f"Loaded {len(docs)} documents (pages). Splitting documents into chunks....")
    if not docs:
        raise ValueError("No readable PDF pages were found.")

    pages_percentage = round(pages_processed * 100 / total_pages) if total_pages else None
    report_progress("splitting_documents", pages_processed=pages_processed, total_pages=total_pages, percentage=pages_percentage, current_file=None)


    # Split the docs into smaller chunks
    text_splitter = RecursiveCharacterTextSplitter(
        chunk_size = 2000,
        chunk_overlap = 500
    )
    chunks = text_splitter.split_documents(documents=docs)
    if not chunks:
        raise ValueError("No extractable text found in the uploaded PDFs.")
    report_progress("indexing_chunks", pages_processed=pages_processed, total_pages=total_pages, percentage=pages_percentage, total_chunks=len(chunks), indexed_chunks=None, current_file=None)


    # Vector Embeddings
    # embedding_model = OllamaEmbeddings(
    #     model='nomic-embed-text',
    #     # model='qwen3-embedding:0.6b',
    #     base_url='http://localhost:11435'
    # )

    embedding_model = OpenAIEmbeddings(
        model='Qwen3-Embedding-0.6B-GGUF:Q8_0',
        base_url='http://localhost:8081/v1',
        openai_api_key='sk-local',
    )

    # embedding_model = OpenAIEmbeddings(
    #     model='gemini-embedding-2',
    #     api_key = GEMINI_API_KEY,
    #     base_url='https://generativelanguage.googleapis.com/v1beta/openai/',
    # )

    vector_store = QdrantVectorStore.from_documents(
        documents=chunks,
        embedding=embedding_model,
        url='http://localhost:6333',
        collection_name=collection_name,
    )   

    print("Indexing of documents done....")
    report_progress("finishing", pages_processed=pages_processed, total_pages=total_pages, percentage=pages_percentage, total_chunks=len(chunks), indexed_chunks=None, current_file=None)

    chunk_counts = Counter(doc.metadata['source'] for doc in chunks)

    chapter_titles = list(dict.fromkeys(
        doc.metadata["chapter_title"]
        for doc in chunks
        if doc.metadata.get("chapter_title")
    ))

    return {
        "stored": True,
        "chunks": len(chunks),
        "source": str(pdf_paths[0]),
        "sources": [str(pdf) for pdf in pdf_paths],
        "document_count": len(pdf_paths),
        "indexed_document_count": len(chunk_counts),
        "chunks_per_document": dict(chunk_counts),
        "collection_name": collection_name,
        "pages_processed": pages_processed,
        "total_pages": total_pages,
        "chapter_titles": chapter_titles,
    }

if __name__ == "__main__":
    pdf_path = "/mnt/d/Books/XII Chemistry State Board.pdf"

    docs, _ = load_all([pdf_path])

    for doc in docs:
        if doc.metadata["page"] in [10, 37, 56, 72, 99]:
            print(
                doc.metadata["page"],
                doc.metadata.get("chapter_title"),
            )

    # chapters = extract_chapters("/mnt/d/Books/A-Course-in-Machine-Learning.pdf")

    # for chapter in chapters:
    #     print(chapter)