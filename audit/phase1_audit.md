# Phase 1 notebook audit

Static review of `notebooks/01_eda_and_baselines.ipynb` at `dc5b300` against contract 1.0.0. Cell numbers are zero-based and include Markdown. No Kaggle data was run. Commit `dcdab9a` subsequently consolidated the notebooks. These findings apply to the original Phase 1 file.

## Validation and calibration

- **High · Cell 10.** GroupKFold separates rescuers and fits TF-IDF/SVD on training rows. However, early stopping selects the iteration using the very fold being scored. Tune rounds on an inner rescuer split, refit on outer training rows and score the untouched fold once.
- **High · Cells 10–13.** Isotonic fitting excludes the current validation labels directly, but its training predictions come from other outer models trained with those labels. Generate inner grouped out-of-fold predictions entirely within each outer training set. Fit and freeze isotonic there before reporting Brier, ECE, subgroups or allocation. Report fold variation and skip single-class subgroup AUC. The random/group gap alone cannot identify a leakage effect.
- **Medium · Cells 6, 8, 10.** The mean comparator includes validation targets. Use fold means. Checking the first 1,000 photo hashes neither isolates duplicate clusters across folds nor tests the claimed JPEG recompression. Group confirmed near-duplicates before splitting and measure errors at distance 6. Check descriptions for post-adoption updates and verify all features were available at listing time.

## Allocation experiment

- **High · Cells 12–14.** Conversion (1.2%, 2.5%, 4%) and tier mix are inputs. Total MYR follows the sampled gift stream regardless of ranking. Compare all policies on identical gifts across many seeds and profile samples, with uncertainty intervals. Report conversion scenarios separately from allocation effects.
- **Medium · Cell 13.** Both baselines exponentiate the same proxy. The risk policy omits twin similarity, uses 65/35 weights and alone attempts a 110% cap. Test the contract’s 55/35/10 ranking with common caps and starting balances. Report Gini, coverage relative to all eligible high-risk pets and net shelter funds after the 90/8/2 split. Two months of food and treating unknown medical history as unmet are assumptions. Speed 4 labels are used for evaluation, not directly for routing.

## Kaggle inputs and export

- **High · Cells 2, 10.** Recursive discovery returns the CSV parent (`…/train`) for nested adoption mounts. CSV fallback then works but sentiment silently resolves under `train/train_sentiment`. A flat `train.csv` alone never passes discovery. Resolve both layouts, return the dataset root and CSV separately, validate columns, reject ambiguous matches and report sentiment coverage. Parse both sentiment values before appending either, so malformed magnitude cannot desynchronize rows.
- **Medium · Cell 6.** Missing or archived images leave empty percentile inputs, corrupt images can halt execution, and one image is compared with itself. Validate extracted paths, count skips and require distinct pairs before summarizing.
- **Release gap · Cells 0, 9–10, 14.** Only metrics and a plot are saved. The 26 base columns omit the four vision features, and the text model adds 12 unsupported SVD columns. Export a refitted 30-feature dump and matching calibration knots, check browser parity and report the promised ordinal QWK separately from binary metrics.
