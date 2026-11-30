import type { DeckReport } from './report.ts';

const pct = new Intl.NumberFormat('pt-BR', {
  style: 'percent',
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});
const money = (value: number, currency: string): string =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).format(value);
const num = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

function line(char = '─', size = 62): string {
  return char.repeat(size);
}

export function formatReport(report: DeckReport): string {
  const out: string[] = [];
  const { counts, legality, consistency, roles, evolution, price } = report;

  out.push(line('═'));
  out.push(' RELATÓRIO DA LISTA');
  out.push(line('═'));
  out.push(
    `Cartas: ${counts.total}/60   ·   Pokémon ${counts.pokemon}   ·   Treinador ${counts.trainer}   ·   Energia ${counts.energy}`,
  );
  out.push('');

  out.push(
    legality.ok
      ? 'LEGALIDADE: ✔ válida'
      : `LEGALIDADE: ✖ ${legality.issues.filter((i) => i.level === 'error').length} erro(s)`,
  );
  for (const issue of legality.issues) {
    const mark = issue.level === 'error' ? '✖' : '⚠';
    const cards = issue.cards?.length ? ` [${issue.cards.join(', ')}]` : '';
    out.push(`  ${mark} ${issue.message}${cards}`);
  }
  out.push('');

  out.push('CONSISTÊNCIA');
  out.push(
    `  Básicos: ${consistency.basics}  →  mão inicial com Básico: ${pct.format(consistency.pOpeningBasic)}` +
      `  (mulligans esperados: ${num.format(consistency.expectedMulligans)})`,
  );
  out.push(
    `  Energia: ${consistency.energy}  →  pelo menos 1 até o T2: ${pct.format(consistency.pEnergyTurn2)}`,
  );
  for (const key of consistency.keyCards) {
    out.push(`  ${key.name} (${key.copies}x)  →  até o T3: ${pct.format(key.pByTurn3)}`);
  }
  out.push('');

  out.push('PAPÉIS');
  const roleEntries = Object.entries(roles.counts).sort((a, b) => b[1] - a[1]);
  if (roleEntries.length === 0) out.push('  (nenhum papel detectado)');
  else out.push(`  ${roleEntries.map(([role, count]) => `${role} ${count}`).join('  ·  ')}`);
  for (const gap of roles.gaps) out.push(`  ⚠ ${gap}`);
  out.push('');

  if (evolution.length > 0) {
    out.push('LINHAS DE EVOLUÇÃO');
    for (const item of evolution) {
      const chain = item.chain
        .map((step) => (step.qty > 0 ? `${step.name} ${step.qty}x` : `${step.name} (fora da lista)`))
        .join('  →  ');
      out.push(`  ${chain}`);
    }
    out.push('');
  }

  out.push('PREÇO');
  out.push(`  EUR ${money(price.eur.total, 'EUR')}   ·   USD ${money(price.usd.total, 'USD')}`);
  for (const item of price.top.slice(0, 5)) {
    out.push(
      `  ${item.name.padEnd(32)} ${money(item.unit, item.currency).padStart(12)}  (${item.qty}x)`,
    );
  }
  const missing = [...new Set([...price.eur.missing, ...price.usd.missing])];
  if (missing.length > 0) out.push(`  ⚠ sem preço: ${missing.join(', ')}`);
  out.push('');

  if (report.warnings.length > 0) {
    out.push('AVISOS DA LISTA');
    for (const warning of report.warnings) out.push(`  ⚠ ${warning}`);
    out.push('');
  }

  return out.join('\n');
}
