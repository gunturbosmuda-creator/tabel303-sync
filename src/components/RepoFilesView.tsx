import { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, FolderOpen } from 'lucide-react';
import type { RepoFile } from '../types';
import { copyToClipboard, downloadTextFile } from '../utils/dataUtils';

interface RepoFilesViewProps {
  files: RepoFile[];
  onDownloadZip: () => void;
  onNotify: (message: string, tone?: 'info' | 'error') => void;
}

export function RepoFilesView({
  files,
  onDownloadZip,
  onNotify,
}: RepoFilesViewProps) {
  const [selectedPath, setSelectedPath] = useState(files[0]?.path ?? 'scraper.py');
  const [copied, setCopied] = useState(false);

  const selectedFile = useMemo(
    () => files.find((f) => f.path === selectedPath) ?? files[0],
    [files, selectedPath]
  );

  const lines = useMemo(
    () => (selectedFile?.content ?? '').split('\n'),
    [selectedFile]
  );

  async function handleCopy() {
    if (!selectedFile) return;
    const ok = await copyToClipboard(selectedFile.content);
    if (ok) {
      setCopied(true);
      onNotify(`Isi ${selectedFile.path} disalin ke clipboard.`);
      window.setTimeout(() => setCopied(false), 1800);
    } else {
      onNotify('Gagal menyalin isi berkas.', 'error');
    }
  }

  function handleDownloadOne() {
    if (!selectedFile) return;
    downloadTextFile(selectedFile.fileName, selectedFile.content);
    onNotify(`Mengunduh ${selectedFile.fileName}.`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] sm:text-3xl [text-wrap:balance]">
            Paket Berkas Repository GitHub
          </h1>
          <p className="mt-1.5 text-xs text-[#475569]">
            {files.length} berkas siap unggah ke repository GitHub Private atau Public · Komentar kode berbahasa Indonesia
          </p>
        </div>
        <button
          type="button"
          onClick={onDownloadZip}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F766E] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#115E59] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" aria-hidden="true" />
          Unduh Semua (.zip)
        </button>
      </div>

      <div className="grid grid-cols-1 overflow-hidden rounded-xl border border-[#E2E8F0] bg-white lg:grid-cols-[290px_1fr]">
        {/* Sidebar Tree */}
        <aside className="border-b border-[#E2E8F0] bg-[#F8FAFC] lg:border-b-0 lg:border-r">
          <div className="flex items-center gap-2 border-b border-[#E2E8F0] px-4 py-3 text-xs font-semibold text-[#334155]">
            <FolderOpen className="h-3.5 w-3.5 text-[#64748B]" aria-hidden="true" />
            Struktur Repository
          </div>
          <nav aria-label="Daftar berkas repository" className="divide-y divide-[#E2E8F0]/70">
            {files.map((file) => {
              const active = file.path === selectedFile?.path;
              const byteSize = new Blob([file.content]).size;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => {
                    setSelectedPath(file.path);
                    setCopied(false);
                  }}
                  className={`flex w-full flex-col items-start px-4 py-3 text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-white text-[#0F766E]'
                      : 'text-[#334155] hover:bg-white/70 hover:text-[#0F172A]'
                  }`}
                >
                  <div className="flex w-full items-center gap-2">
                    <FileCode2
                      className={`h-3.5 w-3.5 shrink-0 ${
                        active ? 'text-[#0F766E]' : 'text-[#64748B]'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="truncate font-mono text-xs font-medium">
                      {file.path}
                    </span>
                  </div>
                  <span className="mt-1 pl-5.5 text-[11px] text-[#64748B] tabular-nums">
                    {byteSize === 0
                      ? 'File kosong (penanda Git)'
                      : `${file.content.split('\n').length} baris · ${byteSize.toLocaleString('id-ID')} B`}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Code Viewer */}
        <div className="min-w-0 flex flex-col">
          {selectedFile && (
            <>
              <div className="flex flex-col gap-3 border-b border-[#E2E8F0] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="font-mono text-sm font-semibold text-[#0F172A] truncate">
                    {selectedFile.path}
                  </div>
                  <p className="mt-0.5 text-xs text-[#64748B]">
                    {selectedFile.description}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] transition-colors hover:bg-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-[#0F766E]" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    {copied ? 'Disalin' : 'Salin'}
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadOne}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-medium text-[#0F172A] transition-colors hover:bg-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Unduh
                  </button>
                </div>
              </div>

              <div className="max-h-[620px] overflow-auto bg-[#0F172A] p-4 text-[#E2E8F0]">
                {selectedFile.content === '' ? (
                  <p className="font-mono text-xs text-[#94A3B8]">
                    (File penanda kosong agar folder data/ tetap tersimpan di Git)
                  </p>
                ) : (
                  <pre className="font-mono text-xs leading-5">
                    <code>
                      {lines.map((line, index) => (
                        <div key={index} className="table-row">
                          <span className="table-cell select-none pr-4 text-right text-[#64748B] tabular-nums">
                            {index + 1}
                          </span>
                          <span className="table-cell whitespace-pre">{line}</span>
                        </div>
                      ))}
                    </code>
                  </pre>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
