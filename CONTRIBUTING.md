# Contributing to AetherPaint

Thank you for helping make **AetherPaint** the best open-source modular AI drawing studio!

## Ways to Contribute
1. **Translations (i18n)**: Add or improve a language dictionary in `frontend/src/i18n/locales.ts`.
2. **Brush Packs**: Share custom brush presets in `frontend/src/engine/brushes.ts`.
3. **AI Providers & Local Models**: Add adapters in `backend/app/providers/router.py` and `frontend/src/ai/aiClient.ts`.
4. **Canvas Filters & Tools**: Extend `frontend/src/engine/filters.ts` or `canvasEngine.ts`.

## Local Checks Before Opening a PR
```bash
# Backend tests
python3 -m unittest discover -s backend/tests -v

# Frontend typecheck & production build
cd frontend && npm run build
```
