---
title: My model scored 0.994 and was not forecasting anything
description: A cash-shortfall classifier looked almost perfect under k-fold cross-validation. Walk-forward evaluation showed it was comparing today’s balance to a threshold. What changed, and what I report now.
date: 2026-12-01
tags: [ff, machine-learning, evaluation]
draft: true
---

FF is a tool I built to warn small businesses before they run short of cash. It reads a company’s own exports — cash flows, receivables, payables, fixed obligations — rebuilds the daily balance, and asks one question for every day: *will the balance drop below a safety buffer within the next 30 days?*

The first model was a plain logistic regression on fourteen features. I evaluated it the way most tutorials do, with stratified k-fold cross-validation, and got a ROC-AUC of **0.994**.

That number was the first real bug in the project.

## Why k-fold lies about time series

K-fold shuffles the rows and assumes they are independent. Mine were not. Each row is one calendar day, and its label is computed from the *next 30 days*. Two rows one day apart share 29 of those 30 days. Shuffle them into folds and nearly the same future ends up on both sides of every split: the model is tested on days whose answer it has, in effect, already seen.

The second problem was quieter. The sample company’s cash grew steadily over the year, so “liquidity gap” and “early in the series” were the same thing. I checked what a single feature could do:

| Measurement | Value |
|---|---|
| ROC-AUC, shuffled k-fold, 14 features | 0.994 |
| ROC-AUC, current balance alone | 0.9926 |

Fourteen features, and almost all of the score came from one of them. The model had learned to compare today’s balance with the buffer. That is a threshold, not a forecast. Shuffled k-fold hid it, because both sides of every split saw the same rising trend.

## Walk-forward: only use what you would have known

The replacement is the rule a live system has to obey anyway. To score day `d`, the model may only train on rows whose 30-day outcome was already known on `d`:

```text
as_of_date + horizon_days <= d
```

The training window grows as the walk moves forward through the history. Each scored day records the predicted probability, the actual outcome and the balance that really happened. Days that cannot be scored — too little history, or only one class in the window so far — are counted and reported, not silently dropped. A backtest that could not run is a finding too.

The engine itself is easy to sanity-check: on a synthetic series with a recurring, learnable pattern, it scores 159 days at 100% accuracy. So when it says a model is weak, the model is weak.

## Beating a baseline is not enough either

With walk-forward in place, I added three more sample companies whose cash really does go up and down, tuned the horizon and buffer per company, and wrote that all three beat their baseline “by a wide margin”.

That sentence did not survive a second look. My baseline was the majority class of each *training* window. Two of the companies had their stress early, so their early windows were mostly gaps, and the baseline kept predicting “gap” into a calm future. It scored 42% and 4% — easy to beat. The honest bar is simply *“never a gap”*, scored on the same days: 92%, 96% and 87%. Against that, the model’s margins were real but small: +7.4, +2.4 and +7.2 points. I corrected the report.

Then I added the comparison I should have started with: a rule with no model at all. **Flag a gap if the balance is already below the buffer today.** A model that cannot beat that is detecting breaches, not predicting them. On one of the three companies, the rule won on accuracy (96.6% vs. 94.2%) and on F1. The interface says so on that company’s page.

## What FF reports now

Every number the app shows is from walk-forward evaluation; the old k-fold figures are kept only as a labelled, optimistic reference. Next to each result it shows:

- the “never a gap” rate and the “already below the buffer” rule, scored on the same days;
- whether the result is conclusive — at least ten scored days of *each* outcome, which one of the companies does not reach;
- for each risk percentage, whether that range has been trustworthy in the backtest.

All of this runs on sample and stress-test data. What real company data would still need is written down in the project as its own report.

## What I took from it

A score that looks too good is a question, not a result. The useful work was not a better model — logistic regression still beats the random forest and gradient boosting I tried — but evaluation that refuses to see the future, and baselines a model actually has to beat. The 0.994 was the most confident number in the project, and the least true.
