import { ClipboardCopy, Download, LoaderCircle } from 'lucide-react';
import { useMemo, useState } from 'react';
import { writePgn } from '@/chess/pgn';
import { annotatedPgn, fileName, type AnnotationOptions, type ReviewedGame } from '@/exporters/annotated';
import { useAnalysis } from '@/state/analysis';
import { describeError } from '@/state/errors';
import { currentNode, useGame } from '@/state/game';
import { Button, Segmented, Toggle } from '../components/controls';
import { Dialog } from '../components/Dialog';
import { copyText, downloadFile, rasterizeText, saveWord } from '../download';
import { showToast } from '../toasts';

type Format = 'annotated' | 'plain' | 'pdf';
const OPTIONS: { key: keyof AnnotationOptions; label: string }[] = [
  { key: 'comments', label: 'Explanations' },
  { key: 'variations', label: 'Better lines' },
  { key: 'evaluations', label: 'Evaluations' },
];

/** Takes a game out of the app: as PGN for other programs, or as a PDF to read and print. */
export function ExportDialog({ onClose }: { onClose: () => void }) {
  const { info, tree, orientation } = useGame();
  const fen = useGame((state) => currentNode(state).fen);
  const { verdicts, stats, opening, explainMove, evidence, source, config } = useAnalysis();
  const reviewed = verdicts.some(Boolean);
  const [format, setFormat] = useState<Format>(reviewed ? 'annotated' : 'plain');
  const [options, setOptions] = useState<AnnotationOptions>({ evaluations: true, comments: true, variations: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const game = useMemo(
    (): ReviewedGame => ({
      headers: info.headers,
      tree,
      result: info.result,
      opening,
      verdicts,
      stats,
      explain: explainMove,
      analysedBy: source ? `${source.engine} at depth ${source.depth}` : null,
    }),
    [info, tree, opening, verdicts, stats, explainMove, source],
  );
  const pgn = useMemo(() => (format === 'annotated' ? annotatedPgn(game, options) : writePgn(info.headers, tree, info.result)), [format, game, options, info, tree]);

  const copy = async (text: string, what: string) => showToast((await copyText(text)) ? `${what} copied.` : 'The browser did not allow copying. Select the text and copy it by hand.');
  const savePdf = async () => {
    setBusy(true);
    setError(null);
    try {
      const { reviewPdf } = await import('@/exporters/pdf');
      const data = await reviewPdf(game, { evidence, curve: config.curve, orientation, moments: 6, rasterize: rasterizeText });
      downloadFile(fileName(info.headers, 'pdf'), data, 'application/pdf');
      onClose();
    } catch (reason) {
      setError(`The PDF could not be made: ${describeError(reason)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="Export"
      onClose={onClose}
      width={640}
      footer={
        format === 'pdf' ? (
          <Button look="primary" icon={busy ? <LoaderCircle size={16} className="animate-spin" /> : <Download size={16} />} disabled={busy} onClick={() => void savePdf()}>{saveWord()} PDF</Button>
        ) : (
          <>
            <Button className="mr-auto" look="ghost" onClick={() => void copy(fen, 'Position')}>Copy position (FEN)</Button>
            <Button icon={<ClipboardCopy size={16} />} onClick={() => void copy(pgn, 'PGN')}>Copy</Button>
            <Button look="primary" icon={<Download size={16} />} onClick={() => { downloadFile(fileName(info.headers, 'pgn'), pgn, 'application/x-chess-pgn'); onClose(); }}>{saveWord()} PGN</Button>
          </>
        )
      }
    >
      <Segmented<Format>
        label="Format"
        value={format}
        onChange={setFormat}
        options={[...(reviewed ? [{ value: 'annotated' as const, label: 'Annotated PGN' }] : []), { value: 'plain', label: 'Plain PGN' }, { value: 'pdf', label: 'PDF report' }]}
      />
      {format === 'pdf' ? (
        <div className="mt-4 space-y-2 text-ink-2">
          <p>{reviewed ? 'Statistics, the graph of winning chances, up to six key moments with diagrams, and the game with its explanations.' : 'The moves of the game. Review it first to get statistics, diagrams and explanations.'}</p>
          <p>Diagrams are drawn from {orientation === 'w' ? "White's" : "Black's"} side, like the board now.</p>
          {error && <p role="alert" className="text-danger">{error}</p>}
        </div>
      ) : (
        <>
          {format === 'annotated' && (
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
              {OPTIONS.map(({ key, label }) => (
                <label key={key} className="flex items-center gap-2.5"><Toggle label={label} checked={options[key]} onChange={(checked) => setOptions({ ...options, [key]: checked })} />{label}</label>
              ))}
            </div>
          )}
          <textarea readOnly aria-label="PGN" value={pgn} rows={14} className="mt-4 block w-full rounded-md border border-line bg-sunken px-3 py-2.5 font-mono text-[12.5px] leading-relaxed text-ink-2" />
        </>
      )}
    </Dialog>
  );
}
