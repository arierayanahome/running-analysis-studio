/** Sumber byte acak-akses. Membaca File per potongan (tidak pernah seluruh file 4K ke RAM). */
export interface ByteSource {
  readonly size: number
  read(offset: number, length: number): Promise<Uint8Array>
}

export function fileByteSource(file: Blob): ByteSource {
  return {
    size: file.size,
    async read(offset, length) {
      const end = Math.min(file.size, offset + length)
      return new Uint8Array(await file.slice(offset, end).arrayBuffer())
    },
  }
}

export function bufferByteSource(bytes: Uint8Array): ByteSource {
  return {
    size: bytes.byteLength,
    async read(offset, length) {
      return bytes.subarray(offset, Math.min(bytes.byteLength, offset + length))
    },
  }
}
