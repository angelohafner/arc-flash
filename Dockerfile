# Use a slim Python base image
FROM python:3.12-slim

# Python runtime behavior
ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# System dependencies (minimal for Streamlit)
RUN apt-get update && apt-get install -y --no-install-recommends \
    build-essential \
    curl \
    fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

# Upgrade pip
RUN python -m pip install --upgrade pip

# Install Python dependencies
COPY requirements.txt ./
RUN pip install -r requirements.txt

# Copy application code
COPY . .

# Expose Streamlit port
EXPOSE 8080

# Run Streamlit
# Change app_streamlit.py if your Streamlit file has a different name
CMD ["streamlit","run","app_streamlit.py","--server.port=8080","--server.address=0.0.0.0","--server.enableCORS=false","--server.headless=true"]
