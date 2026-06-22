# Chess Insights Pro

Full Insights-style dashboard for Chess.com usernames, backed by Chess.com Insights service data.

## Run

This project now uses a local Node proxy (`server.js`) to avoid browser CORS blocks on Chess.com Insights endpoints.

```powershell
cd d:\Project\Insights
node server.js
```

Open:

`http://localhost:5500`

## Optional URL Params

You can prefill filters from query params:

`http://localhost:5500/?user=hikaru&type=all&timeClass=blitz&dateRange=last30`

Custom range example:

`http://localhost:5500/?user=hikaru&type=rated&timeClass=rapid&dateRange=customRange&from=60&to=0`

## Implemented Sections

- Overview (games and W/D/L over time)
- Accuracy (average, by result, by move number)
- Results by opponent rating
- Game results by reason (win/draw/loss donuts)
- Game shapes (distribution, results, accuracy)
- Game phases (end phase, phase accuracy, phase results)
- Openings performance (top openings, W/D/L bars)
- Mastery (average book depth, trend, opening table)
- Tactics (forks, mates, hanging pieces, free pieces, pins)
- Moves (classification table + over-time stacked profile)
- Pieces (moves per piece + accuracy per piece)
- Castling (phase distribution + result split)
- Calendar (time of day and day of week)
