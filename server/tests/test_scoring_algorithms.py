"""Rule-based tests for the web/server Cartographers scoring algorithms.

These expectations are derived from the Dized rules pages for the 16 scoring
cards and target the current server scoring API.
"""

import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from server.app.services.game_constants import TILES_DICT
from server.app.services import scoring_algorithms as sa


P = TILES_DICT["playable"].val
W = TILES_DICT["water"].val
F = TILES_DICT["farm"].val
V = TILES_DICT["village"].val
T = TILES_DICT["forest"].val
M = TILES_DICT["monster"].val
N = TILES_DICT["mountain"].val


def make_board(size: int) -> list[list[int]]:
    return [[P] * size for _ in range(size)]


def place(board: list[list[int]], terrain: int, *positions: tuple[int, int]) -> list[list[int]]:
    for row, col in positions:
        board[row][col] = terrain
    return board


def make_ruins_map(size: int, *positions: tuple[int, int]) -> list[list[bool]]:
    ruins = [[False] * size for _ in range(size)]
    for row, col in positions:
        ruins[row][col] = True
    return ruins


class TestBorderlands:
    def test_scores_complete_rows_and_columns(self) -> None:
        board = make_board(5)
        board[0] = [W, F, V, T, N]
        place(board, N, (1, 4), (2, 4), (3, 4), (4, 4))
        assert sa.score_borderlands(board) == 12

    def test_mountains_count_as_filled_spaces(self) -> None:
        board = make_board(3)
        board[1] = [N, N, N]
        assert sa.score_borderlands(board) == 6


class TestWildholds:
    def test_only_qualifying_clusters_score(self) -> None:
        board = make_board(8)
        place(board, V, (0, 0), (0, 1), (0, 2), (1, 0), (1, 1), (1, 2))
        place(board, V, (5, 5), (5, 6), (6, 5), (6, 6), (7, 5))
        assert sa.score_wildholds(board) == 8

    def test_multiple_large_clusters_each_score(self) -> None:
        board = make_board(8)
        place(board, V, (0, 0), (0, 1), (0, 2), (1, 0), (1, 1), (1, 2))
        place(board, V, (5, 4), (5, 5), (5, 6), (6, 4), (6, 5), (6, 6))
        assert sa.score_wildholds(board) == 16


class TestCanalLake:
    def test_each_space_scores_once_even_with_multiple_adjacencies(self) -> None:
        board = make_board(5)
        place(board, W, (2, 2))
        place(board, F, (2, 1), (2, 3))
        assert sa.score_canallake(board) == 3

    def test_non_adjacent_water_and_farm_do_not_score(self) -> None:
        board = make_board(5)
        place(board, W, (0, 0))
        place(board, F, (4, 4))
        assert sa.score_canallake(board) == 0


class TestSentinelWood:
    def test_corner_still_scores_only_once(self) -> None:
        board = make_board(5)
        place(board, T, (0, 0), (0, 3), (2, 2))
        assert sa.score_sentinelwood(board) == 2


class TestGreenbough:
    def test_rows_and_columns_are_scored_separately(self) -> None:
        board = make_board(5)
        place(board, T, (0, 0), (0, 4), (4, 0))
        assert sa.score_greenbough(board) == 4

    def test_single_forest_can_score_twice(self) -> None:
        board = make_board(5)
        place(board, T, (2, 2))
        assert sa.score_greenbough(board) == 2


class TestTreetower:
    def test_corner_edge_counts_toward_surrounding(self) -> None:
        board = make_board(3)
        place(board, T, (0, 0))
        place(board, W, (0, 1))
        place(board, F, (1, 0))
        assert sa.score_treetower(board) == 1

    def test_open_side_prevents_scoring(self) -> None:
        board = make_board(5)
        place(board, T, (2, 2))
        place(board, W, (2, 1), (2, 3), (1, 2))
        assert sa.score_treetower(board) == 0

    def test_four_filled_neighbors_score(self) -> None:
        board = make_board(5)
        place(board, T, (2, 2))
        place(board, W, (2, 1))
        place(board, F, (2, 3))
        place(board, V, (1, 2))
        place(board, N, (3, 2))
        assert sa.score_treetower(board) == 1


class TestStonevale:
    def test_two_mountains_connected_by_one_forest_cluster_score_both(self) -> None:
        board = make_board(5)
        place(board, N, (2, 1), (2, 3))
        place(board, T, (2, 2))
        assert sa.score_stonevale(board) == 6

    def test_single_mountain_with_forest_but_no_other_mountain_scores_zero(self) -> None:
        board = make_board(5)
        place(board, N, (2, 1))
        place(board, T, (2, 2))
        assert sa.score_stonevale(board) == 0

    def test_one_mountain_cannot_score_more_than_once(self) -> None:
        board = make_board(7)
        place(board, N, (3, 1), (3, 3), (3, 5))
        place(board, T, (3, 2), (3, 4))
        assert sa.score_stonevale(board) == 9


class TestGreengold:
    def test_cluster_scores_once_when_adjacent_to_three_terrain_types(self) -> None:
        board = make_board(6)
        place(board, V, (2, 2), (2, 3), (3, 2))
        place(board, W, (1, 2))
        place(board, F, (1, 3))
        place(board, T, (2, 1))
        assert sa.score_greengold(board) == 3

    def test_scoring_is_per_cluster_not_per_village_space(self) -> None:
        board = make_board(5)
        place(board, V, (2, 2), (2, 3))
        place(board, W, (1, 2))
        place(board, F, (1, 3))
        place(board, M, (2, 1))
        assert sa.score_greengold(board) == 3

    def test_cluster_with_only_two_adjacent_terrain_types_scores_zero(self) -> None:
        board = make_board(5)
        place(board, V, (2, 2), (2, 3))
        place(board, W, (1, 2), (3, 2))
        place(board, F, (1, 3), (3, 3))
        assert sa.score_greengold(board) == 0


class TestShieldgate:
    def test_scores_second_largest_cluster(self) -> None:
        board = make_board(9)
        place(board, V, (0, 0), (0, 1), (1, 0), (1, 1))
        place(board, V, (4, 0), (4, 1), (4, 2))
        place(board, V, (8, 8))
        assert sa.score_shieldgate(board) == 6

    def test_single_cluster_scores_zero(self) -> None:
        board = make_board(5)
        place(board, V, (1, 1), (1, 2), (2, 1))
        assert sa.score_shieldgate(board) == 0


class TestGreatCity:
    def test_uses_largest_valid_cluster(self) -> None:
        board = make_board(7)
        place(board, V, (1, 1), (1, 2), (2, 1), (2, 2))
        place(board, N, (2, 3))
        place(board, V, (5, 3), (5, 4), (5, 5))
        assert sa.score_greatcity(board) == 3

    def test_returns_zero_if_every_cluster_touches_a_mountain(self) -> None:
        board = make_board(6)
        place(board, V, (1, 1), (1, 2))
        place(board, N, (1, 3))
        place(board, V, (4, 3), (4, 4))
        place(board, N, (3, 4))
        assert sa.score_greatcity(board) == 0


class TestGoldenGranary:
    def test_farm_on_ruin_and_water_adjacent_to_ruin_both_score(self) -> None:
        board = make_board(5)
        place(board, F, (2, 2))
        place(board, W, (2, 3))
        ruins = make_ruins_map(5, (2, 2), (1, 3))
        assert sa.score_goldengranary(board, ruins) == 4

    def test_water_on_ruin_and_farm_next_to_ruin_do_not_score(self) -> None:
        board = make_board(5)
        place(board, W, (2, 2))
        place(board, F, (2, 3))
        ruins = make_ruins_map(5, (2, 2))
        assert sa.score_goldengranary(board, ruins) == 0


class TestMagesValley:
    def test_water_and_farm_adjacent_to_same_mountain_both_score(self) -> None:
        board = make_board(5)
        place(board, N, (2, 2))
        place(board, W, (2, 3))
        place(board, F, (2, 1))
        assert sa.score_magesvalley(board) == 3

    def test_one_water_space_next_to_two_mountains_scores_once(self) -> None:
        board = make_board(5)
        place(board, N, (2, 1), (2, 3))
        place(board, W, (2, 2))
        assert sa.score_magesvalley(board) == 2


class TestShoresideExpanse:
    def test_internal_isolated_farm_and_water_clusters_both_score(self) -> None:
        board = make_board(7)
        place(board, F, (2, 2), (2, 3))
        place(board, W, (4, 4))
        assert sa.score_shoresideexpanse(board) == 6

    def test_clusters_touching_edge_or_opposite_terrain_do_not_score(self) -> None:
        board = make_board(7)
        place(board, F, (0, 3))
        place(board, W, (3, 3))
        place(board, F, (3, 4))
        assert sa.score_shoresideexpanse(board) == 0


class TestShoresideExpanseGrid:
    """Test with specific 5x5 grid:
    f f e e e
    e e w f e
    o w w e w
    e e e e w
    e f f e e
    where e=playable, f=farm, w=water, o=village(other)
    """
    def test_user_grid_scores_zero(self) -> None:
        # No cluster is both isolated from opposing type AND away from edge
        board = [
            [F, F, P, P, P],  # row 0: farm cluster on top edge
            [P, P, W, F, P],  # row 1: water adj to farm
            [V, W, W, P, W],  # row 2: water cluster, water on right edge
            [P, P, P, P, W],  # row 3: water on right edge
            [P, F, F, P, P],  # row 4: farm on bottom edge
        ]
        assert sa.score_shoresideexpanse(board) == 0

    def test_user_grid_with_padding_scores_three(self) -> None:
        # Same grid but with extra playable row at bottom and column on left
        # The farm cluster at (4,2)+(4,3) is no longer on the edge
        board = [
            [F, F, P, P, P, P],  # row 0: farm on top edge → X
            [P, P, W, F, P, P],  # row 1: farm adj to water → X
            [V, W, W, P, W, P],  # row 2: water adj to farm via (1,3)→(1,4) → X
            [P, P, P, P, W, P],  # row 3: water on right edge → X
            [P, F, F, P, P, P],  # row 4: farm cluster NOT on edge, NOT adj water → ★3
            [P, P, P, P, P, P],  # row 5: padding
        ]
        assert sa.score_shoresideexpanse(board) == 6

    def test_isolated_farm_in_center_scores(self) -> None:
        # A farm cluster fully in the interior, not touching water
        board = make_board(7)
        place(board, F, (3, 3), (3, 4))
        assert sa.score_shoresideexpanse(board) == 3

    def test_isolated_water_in_center_scores(self) -> None:
        board = make_board(7)
        place(board, W, (3, 3))
        assert sa.score_shoresideexpanse(board) == 3

    def test_farm_on_edge_does_not_score(self) -> None:
        board = make_board(7)
        place(board, F, (0, 3))
        assert sa.score_shoresideexpanse(board) == 0

    def test_water_adjacent_to_farm_does_not_score(self) -> None:
        board = make_board(7)
        place(board, W, (3, 3))
        place(board, F, (3, 4))
        assert sa.score_shoresideexpanse(board) == 0

    def test_farm_adjacent_to_water_does_not_score(self) -> None:
        board = make_board(7)
        place(board, F, (3, 3))
        place(board, W, (3, 4))
        assert sa.score_shoresideexpanse(board) == 0


class TestTheCauldrons:
    def test_internal_and_corner_empty_spaces_can_both_score(self) -> None:
        board = [[W] * 4 for _ in range(4)]
        board[0][0] = P
        board[2][2] = P
        assert sa.score_thecauldrons(board) == 2

    def test_adjacent_empty_spaces_are_not_surrounded(self) -> None:
        board = [[W] * 5 for _ in range(5)]
        board[2][2] = P
        board[2][3] = P
        assert sa.score_thecauldrons(board) == 0


class TestTheBrokenRoad:
    def test_scores_main_diagonal_from_bottom_left_to_top_right(self) -> None:
        board = make_board(5)
        place(board, W, (4, 0), (3, 1), (2, 2), (1, 3), (0, 4))
        assert sa.score_thebrokenroad(board) == 3

    def test_scores_shorter_diagonal_that_starts_on_left_edge(self) -> None:
        board = make_board(5)
        place(board, W, (3, 0), (2, 1), (1, 2), (0, 3))
        assert sa.score_thebrokenroad(board) == 3

    def test_opposite_diagonal_direction_does_not_score(self) -> None:
        board = make_board(5)
        place(board, W, (0, 0), (1, 1), (2, 2), (3, 3), (4, 4))
        assert sa.score_thebrokenroad(board) == 0


class TestLostBarony:
    def test_three_by_three_square_scores_nine(self) -> None:
        board = make_board(5)
        for row in range(3):
            for col in range(3):
                board[row][col] = W
        assert sa.score_lostbarony(board) == 9

    def test_only_largest_square_counts(self) -> None:
        board = make_board(6)
        for row in range(4):
            for col in range(4):
                board[row][col] = W
        board[5][5] = W
        assert sa.score_lostbarony(board) == 12
