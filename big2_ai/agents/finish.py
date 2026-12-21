"""Forced finishes common to the heuristic agents."""

from typing import List, Optional

from ..env.game import Move


def winning_play(legal: List[Move], hand_size: int, leading: bool) -> Optional[Move]:
    if hand_size > 5:
        return None
    for move in legal:
        if len(move.cards) == hand_size:
            return move
    # Only a single can answer a single. Leading 2♠ guarantees the last lead.
    if leading and hand_size == 2:
        for move in legal:
            if len(move.cards) == 1 and move.cards[0] == 51:
                return move
    return None
