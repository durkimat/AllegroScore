FROM ubuntu:22.04 AS builder

RUN apt-get update && apt-get install -y \
    git cmake ninja-build g++ pkg-config qt6-base-dev \
    libgl1-mesa-dev \
    && rm -rf /var/lib/apt/lists/*

# Build the local sources (not a fresh clone) so the image matches the working tree
WORKDIR /app
COPY . .
RUN cmake -B build -G Ninja -DCMAKE_BUILD_TYPE=Release \
    && cmake --build build -j"$(nproc)"

FROM ubuntu:22.04
RUN apt-get update && apt-get install -y \
    libqt6widgets6 libqt6network6 libqt6xml6 libfontconfig1 \
    && rm -rf /var/lib/apt/lists/*

COPY --from=builder /app/build/AllegroScore /usr/local/bin/AllegroScore
COPY --from=builder /app/build/_deps/verovio-src/data /usr/local/share/verovio
ENV VEROVIO_DATA_DIR=/usr/local/share/verovio
ENV QT_QPA_PLATFORM=offscreen
ENTRYPOINT ["/usr/local/bin/AllegroScore"]
