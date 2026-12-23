# Arrival days: say it once, see where it holds

An interactive prototype. A property manager with 150 listings on four booking channels wants guests to arrive only on Fridays and Saturdays in July and August. Today that means four setups. This turns them into one rule and shows where each channel can follow it.

| Channel | What it can do with arrival days | Result |
|---|---|---|
| A | Weekdays, but only for the whole year | Close match, with a long minimum stay on closed dates |
| B | Single dates closed to arrival | Exact |
| C | Weekdays for a date range | Exact |
| D | Nothing | Can't apply: keep it open with alerts, or close the dates |

## Try it

Open `prototype/index.html` in a browser, or run:

```
python3 -m http.server 8000 --directory prototype
```

The "About" link at the top has a five-minute walkthrough.

## Test it

```
pip install playwright      # uses the installed Google Chrome
python3 tests/click_through.py
```

Plain HTML, CSS and JavaScript. No build step, no backend. All data is sample data.

This is a take-home concept by Victor Balta. It is not an official Hostaway product.
