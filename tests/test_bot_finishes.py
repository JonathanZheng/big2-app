"""Winning plays shared by both standard-rule heuristic agents."""

import pytest

from big2_ai.agents import select_action_greedy_bot, select_action_smart_bot
from big2_ai.env.game import Big2Game, Move


@pytest.mark.parametrize("bot", [select_action_greedy_bot, select_action_smart_bot])
@pytest.mark.parametrize("hand,last,expected", [
    ([4, 5, 6, 44, 45], None, [4, 5, 6, 44, 45]),
    ([11, 15, 19, 23, 27], [0, 1, 2, 3, 4], [11, 15, 19, 23, 27]),
    ([4, 51], None, [51]),
    ([48, 51], None, [48, 51]),
    ([4, 50], None, [4]),
])
def test_finishing_moves(bot, hand, last, expected):
    game = Big2Game(seed=0)
    game.first_move = False
    game.current_player = 0
    game.hands = [hand, [7], [30, 31], [40, 41]]
    game.last_move = Move(last, 3) if last else None
    assert sorted(bot(game, 0).cards) == expected
