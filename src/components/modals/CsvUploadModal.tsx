import React, { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileSpreadsheet, RotateCcw, Upload, X } from 'lucide-react';
import { useTradingStore } from '../../store/useTradingStore';
import {
  ParsedCsvPreview,
  parseCsvWithMapping,
  previewCsvFile,
} from '../../data/csvParser';
import { CsvColumnMapping, CurrencyCode } from '../../types/trading';
import { createId } from '../../utils/id';

export const CsvUploadModal: React.FC = () => {
  const open = useTradingStore((s) => s.csvModalOpen);
  const setOpen = useTradingStore((s) => s.setCsvModalOpen);
  const loadDataset = useTradingStore((s) => s.loadDataset);
  const resetToDemoDataset = useTradingStore((s) => s.resetToDemoDataset);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ParsedCsvPreview | null>(null);
  const [mapping, setMapping] = useState<CsvColumnMapping | null>(null);
  const [symbol, setSymbol] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>('INR');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const resetForm = () => {
    setFile(null);
    setPreview(null);
    setMapping(null);
    setError(null);
    setLoading(false);
  };

  const handleClose = () => {
    resetForm();
    setOpen(false);
  };

  const handleFileSelected = async (f: File) => {
    setError(null);
    setLoading(true);
    try {
      const prev = await previewCsvFile(f);
      setFile(f);
      setPreview(prev);
      setMapping(prev.suggestedMapping);
      const baseName = f.name.replace(/\.csv$/i, '').toUpperCase().slice(0, 18);
      setSymbol(baseName || 'CUSTOM');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read CSV file.');
    } finally {
      setLoading(false);
    }
  };

  const handleImport = async () => {
    if (!file || !mapping) return;
    if (!mapping.timeColumn || !mapping.openColumn || !mapping.highColumn || !mapping.lowColumn || !mapping.closeColumn) {
      setError('Please map Time, Open, High, Low, and Close columns before importing.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const result = await parseCsvWithMapping(file, mapping);
      loadDataset(
        {
          id: createId('csv'),
          name: file.name.replace(/\.csv$/i, ''),
          symbol: symbol.trim().toUpperCase() || 'CUSTOM',
          source: 'csv',
          baseTimeframe: result.baseTimeframe,
          barCount: result.candles.length,
          startTime: result.candles[0].time,
          endTime: result.candles[result.candles.length - 1].time,
          tickSize: result.tickSize,
          pricePrecision: result.precision,
          currency,
        },
        result.candles
      );
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse CSV rows.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#1e222d] border border-[#363c4e] rounded-lg shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#2a2e39] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-[#5b8cff]" />
            <h2 className="text-[13px] font-semibold text-[#e2e8f0]">
              Import Historical OHLCV Dataset (CSV)
            </h2>
          </div>
          <button
            onClick={handleClose}
            className="p-1 rounded text-[#787b86] hover:text-[#e2e8f0] hover:bg-[#2a2e39]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto space-y-4">
          {!preview ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const dropped = e.dataTransfer.files[0];
                if (dropped) handleFileSelected(dropped);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors ${
                dragging
                  ? 'border-[#2962ff] bg-[#2962ff]/10'
                  : 'border-[#363c4e] bg-[#131722] hover:border-[#2962ff]/70'
              }`}
            >
              <Upload className="w-8 h-8 text-[#5b8cff] mx-auto mb-2" />
              <p className="text-[13px] font-medium text-[#e2e8f0]">
                Drag & drop your OHLCV CSV file here
              </p>
              <p className="text-[11px] text-[#787b86] mt-1">
                Supports Unix timestamps (s/ms), ISO-8601, DD-MM-YYYY, IST/UTC & split Date/Time columns
              </p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const picked = e.target.files?.[0];
                  if (picked) handleFileSelected(picked);
                }}
              />
            </div>
          ) : (
            mapping && (
              <div className="space-y-4">
                <div className="flex items-center justify-between px-3 py-2 rounded bg-[#131722] border border-[#2a2e39]">
                  <div className="flex items-center gap-2 text-[11.5px]">
                    <CheckCircle2 className="w-4 h-4 text-[#26a69a]" />
                    <span className="font-medium text-[#e2e8f0]">{file?.name}</span>
                    <span className="text-[#787b86] font-mono">
                      ({preview.totalRows.toLocaleString()} rows)
                    </span>
                  </div>
                  <button
                    onClick={resetForm}
                    className="text-[11px] text-[#5b8cff] hover:underline"
                  >
                    Change file
                  </button>
                </div>

                {/* Metadata */}
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] text-[#9ca3af] mb-1">Symbol Label</label>
                    <input
                      value={symbol}
                      onChange={(e) => setSymbol(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded bg-[#131722] border border-[#2a2e39] focus:border-[#2962ff] text-[12px] text-[#e2e8f0] outline-none font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#9ca3af] mb-1">Currency</label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                      className="w-full px-2.5 py-1.5 rounded bg-[#131722] border border-[#2a2e39] text-[12px] text-[#e2e8f0] outline-none"
                    >
                      <option value="INR">INR (₹)</option>
                      <option value="USD">USD ($)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#9ca3af] mb-1">Naive Timestamp TZ</label>
                    <select
                      value={mapping.naiveTimezone}
                      onChange={(e) =>
                        setMapping({
                          ...mapping,
                          naiveTimezone: e.target.value as CsvColumnMapping['naiveTimezone'],
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded bg-[#131722] border border-[#2a2e39] text-[12px] text-[#e2e8f0] outline-none"
                    >
                      <option value="UTC">UTC</option>
                      <option value="IST">IST (+05:30)</option>
                      <option value="LOCAL">Browser Local</option>
                    </select>
                  </div>
                </div>

                {/* Flexible Column Mapping */}
                <div>
                  <div className="text-[11px] font-medium text-[#9ca3af] mb-1.5">Column Mapping</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {(
                      [
                        { key: 'timeColumn', label: 'Date / Time *' },
                        { key: 'separateTimeColumn', label: 'Time Only (opt)' },
                        { key: 'openColumn', label: 'Open *' },
                        { key: 'highColumn', label: 'High *' },
                        { key: 'lowColumn', label: 'Low *' },
                        { key: 'closeColumn', label: 'Close *' },
                        { key: 'volumeColumn', label: 'Volume (opt)' },
                      ] as const
                    ).map((field) => (
                      <div key={field.key}>
                        <label className="block text-[10px] text-[#787b86] mb-1">{field.label}</label>
                        <select
                          value={(mapping[field.key] as string | undefined) ?? ''}
                          onChange={(e) =>
                            setMapping({
                              ...mapping,
                              [field.key]: e.target.value || undefined,
                            })
                          }
                          className="w-full px-2 py-1 rounded bg-[#131722] border border-[#2a2e39] text-[11px] text-[#e2e8f0] outline-none"
                        >
                          <option value="">— None —</option>
                          {preview.headers.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Sample Rows Preview */}
                <div className="border border-[#2a2e39] rounded overflow-x-auto bg-[#131722]">
                  <table className="w-full text-[10.5px] font-mono">
                    <thead className="bg-[#1a1e28] text-[#787b86]">
                      <tr>
                        {preview.headers.map((h) => (
                          <th key={h} className="px-2 py-1 text-left border-b border-[#2a2e39] whitespace-nowrap">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {preview.rows.slice(0, 4).map((row, idx) => (
                        <tr key={idx} className="border-b border-[#2a2e39]/50 text-[#9ca3af]">
                          {preview.headers.map((h) => (
                            <td key={h} className="px-2 py-1 whitespace-nowrap">
                              {row[h]}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )
          )}

          {error && (
            <div className="flex items-center gap-2 px-3 py-2 rounded bg-[#ef5350]/12 border border-[#ef5350]/40 text-[#f87171] text-[11.5px]">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-[#2a2e39] flex items-center justify-between bg-[#1a1e28]">
          <button
            onClick={() => {
              resetToDemoDataset();
              handleClose();
            }}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] text-[#9ca3af] hover:text-[#e2e8f0] hover:bg-[#2a2e39] transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Load Sample NIFTY 50 (15D)</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={handleClose}
              className="px-3 py-1.5 rounded text-[11.5px] text-[#9ca3af] hover:text-[#e2e8f0] hover:bg-[#2a2e39]"
            >
              Cancel
            </button>
            <button
              disabled={!preview || loading}
              onClick={handleImport}
              className="px-4 py-1.5 rounded bg-[#2962ff] hover:bg-[#1e53e5] disabled:opacity-40 text-white text-[11.5px] font-medium transition-colors"
            >
              {loading ? 'Parsing…' : 'Import & Load Chart'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
