# Iconoplasm

19,381 [CC0](LICENSE) character icons — one for every human protein-coding gene, in two variants: **labeled icons** (for diagrams and slides) and **unlabeled portraits** (for 2D→3D pipelines, games, and compositing).

**[Browse archive](https://iconoplasm.brinedew.bio)** · **[Diagram Studio](https://iconoplasm.brinedew.bio/studio)** · **[Variants](#variants)** · **[Download](#download)** · **[Programmatic access](#programmatic-access)**

<table>
  <tr>
    <td align="center" valign="top" width="33%">
      <a href="https://iconoplasm.brinedew.bio/gene/TP53"><img src="blot/T/TP53.webp" width="250" alt="TP53 — tumor protein p53"></a><br>
      <a href="https://iconoplasm.brinedew.bio/gene/TP53"><b>TP53</b></a>
    </td>
    <td align="center" valign="top" width="33%">
      <a href="https://iconoplasm.brinedew.bio/gene/EGFR"><img src="blot/E/EGFR.webp" width="250" alt="EGFR — epidermal growth factor receptor"></a><br>
      <a href="https://iconoplasm.brinedew.bio/gene/EGFR"><b>EGFR</b></a>
    </td>
    <td align="center" valign="top" width="33%">
      <a href="https://iconoplasm.brinedew.bio/gene/SHH"><img src="blot/S/SHH.webp" width="250" alt="SHH — sonic hedgehog signaling molecule"></a><br>
      <a href="https://iconoplasm.brinedew.bio/gene/SHH"><b>SHH</b></a>
    </td>
  </tr>
  <tr>
    <td align="center" valign="top" width="33%">
      <a href="https://iconoplasm.brinedew.bio/gene/NOTCH1"><img src="blot/N/NOTCH1.webp" width="250" alt="NOTCH1 — notch receptor 1"></a><br>
      <a href="https://iconoplasm.brinedew.bio/gene/NOTCH1"><b>NOTCH1</b></a>
    </td>
    <td align="center" valign="top" width="33%">
      <a href="https://iconoplasm.brinedew.bio/gene/KRAS"><img src="blot/K/KRAS.webp" width="250" alt="KRAS — KRas proto-oncogene, GTPase"></a><br>
      <a href="https://iconoplasm.brinedew.bio/gene/KRAS"><b>KRAS</b></a>
    </td>
    <td align="center" valign="top" width="33%">
      <a href="https://iconoplasm.brinedew.bio/gene/MYC"><img src="blot/M/MYC.webp" width="250" alt="MYC — MYC proto-oncogene, bHLH transcription factor"></a><br>
      <a href="https://iconoplasm.brinedew.bio/gene/MYC"><b>MYC</b></a>
    </td>
  </tr>
</table>

<p align="center">
  <a href="https://iconoplasm.brinedew.bio/gene/TP53">
    <img src=".github/preview/tp53-card.png" alt="TP53 specimen sheet on iconoplasm.brinedew.bio" width="840">
  </a>
</p>

Each character is grounded in public gene databases (HGNC, UniProt, Pfam, Human Protein Atlas, gnomAD): molecular weight, discovery year, protein family, cancer role, and expression data determine the traits on its sheet at [iconoplasm.brinedew.bio](https://iconoplasm.brinedew.bio).

## Variants

| Variant | Path in this repo | Format | Use for |
| --- | --- | --- | --- |
| **Labeled icon** | `blot/{FIRST LETTER}/{SYMBOL}.webp` | 768 × 1024 WebP (~130 KB), symbol & full name painted on | Pathway diagrams, slides, posters, flashcards |
| **Unlabeled portrait** | `portrait/{FIRST LETTER}/{SYMBOL}.webp` | ~398 × 512 WebP (~40 KB), no text | 2D→3D pipelines, game sprites, video, compositing |

Need the full-resolution unlabeled portrait (~900 × 1178 WebP)? Read `portrait_sha256` from [`index.json`](index.json) and fetch `https://img.brinedew.bio/portraits/v1/{FIRST_2_HEX}/{PORTRAIT_SHA256}/full.webp`.

## Download

- **PNG for slides or papers:** Open [iconoplasm.brinedew.bio](https://iconoplasm.brinedew.bio), search by symbol or common name (`p53`, `insulin`), and click the printer icon on the gene page to save a `.png`.
- **Pathway figures in the browser:** Open [Diagram Studio](https://iconoplasm.brinedew.bio/studio), paste a list of gene names, draw arrows and compartments, and export PNG or SVG.
- **Single `.webp` from GitHub:** Open [`blot/`](blot) (labeled) or [`portrait/`](portrait) (unlabeled) → first letter → `{SYMBOL}.webp` → **Download raw file**.

## Programmatic access

Paths use the uppercase HGNC symbol:

- **Labeled icon URL:** `https://raw.githubusercontent.com/Brinedew/iconoplasm-blots/main/blot/N/NOTCH1.webp`
- **Unlabeled portrait URL:** `https://raw.githubusercontent.com/Brinedew/iconoplasm-blots/main/portrait/N/NOTCH1.webp`
- **Manifest:** [`index.json`](index.json) lists all 19,381 symbols with full names, labeled paths, unlabeled paths, hashes, and byte sizes.
- **Aliases and external IDs** (`p53`, `IL-1β`, UniProt accessions): resolve to uppercase HGNC symbols first, or call `POST https://iconoplasm.brinedew.bio/api/public/v1/images/resolve` ([API reference](https://iconoplasm.brinedew.bio/developers)).

<details>
<summary><b>Sparse git checkout (fetch specific genes without cloning the full repo — works in GitHub-only sandboxes such as Claude.ai)</b></summary>

```sh
git clone --depth 1 --filter=blob:none --no-checkout https://github.com/Brinedew/iconoplasm-blots.git
cd iconoplasm-blots

# Labeled icons for a pathway diagram:
git checkout main -- blot/N/NOTCH1.webp blot/D/DLL1.webp blot/R/RBPJ.webp

# Or unlabeled portraits for a 2D-to-3D / sprite pipeline:
git checkout main -- portrait/T/TP53.webp portrait/E/EGFR.webp
```

</details>

<details>
<summary><b>Embed an icon in an offline SVG (Python)</b></summary>

```python
import base64

data = base64.b64encode(open("blot/N/NOTCH1.webp", "rb").read()).decode()
image = f'<image href="data:image/webp;base64,{data}" width="192" height="256"/>'
```

In a sandbox with no network access, link the `raw.githubusercontent.com` URL instead of embedding base64; browsers with internet access will load it when the SVG is opened (Claude.ai's inline preview renders only embedded images).

</details>

## Updates and license

When voters on [iconoplasm.brinedew.bio](https://iconoplasm.brinedew.bio) pick a new portrait for a gene, [`.github/workflows/sync.yml`](.github/workflows/sync.yml) copies both the updated labeled icon and unlabeled portrait here automatically, usually within a few hours.

All files are dedicated to the public domain under [CC0 1.0](LICENSE) — no attribution required.
