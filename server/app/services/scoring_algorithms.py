import numpy as np

from .game_constants import RUINS, TILES_DICT


def _dfs(i, j, cluster, visited):
    if i < 0 or i >= len(visited) or j < 0 or j >= len(visited[0]) or visited[i][j]:
        return
    cluster.append((i, j))
    visited[i][j] = True
    for dx, dy in [(1, 0), (-1, 0), (0, 1), (0, -1)]:
        _dfs(i + dx, j + dy, cluster, visited)


def score_borderlands(board):
    arr = np.array(board)
    empty_val = TILES_DICT["empty"].val
    playable_val = TILES_DICT["playable"].val
    filled = (arr != empty_val) & (arr != playable_val)
    full_rows = np.count_nonzero(np.all(filled, axis=1))
    full_cols = np.count_nonzero(np.all(filled, axis=0))
    return (full_rows + full_cols) * 6


def score_wildholds(board):
    visited = np.array(board) != TILES_DICT["village"].val
    clusters = []

    for i in range(len(board)):
        for j in range(len(board[0])):
            if not visited[i][j]:
                cluster = []
                _dfs(i, j, cluster, visited)
                if cluster:
                    clusters.append(cluster)

    return sum(8 for cluster in clusters if len(cluster) >= 6)


def score_canallake(board):
    def check_neighbours(board, x, y, value):
        potential_neighbours = [(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)]
        valid_neighbours = [
            (x, y)
            for x, y in potential_neighbours
            if 0 <= x < len(board) and 0 <= y < len(board[0])
        ]
        for x, y in valid_neighbours:
            if board[x][y] == value:
                return True
        return False

    scoring_board = np.zeros((len(board), len(board[0])), dtype=int)
    for x in range(len(board)):
        for y in range(len(board[0])):
            if board[x][y] == TILES_DICT["water"].val and check_neighbours(
                board, x, y, TILES_DICT["farm"].val
            ):
                scoring_board[x][y] = 1
            elif board[x][y] == TILES_DICT["farm"].val and check_neighbours(
                board, x, y, TILES_DICT["water"].val
            ):
                scoring_board[x][y] = 1

    return int(np.sum(scoring_board))


def score_sentinelwood(board):
    rows, cols = len(board), len(board[0])
    forest_tile = TILES_DICT["forest"].val
    score = 0

    for j in range(cols):
        if board[0][j] == forest_tile:
            score += 1
        if board[rows - 1][j] == forest_tile:
            score += 1

    for i in range(1, rows - 1):
        if board[i][0] == forest_tile:
            score += 1
        if board[i][cols - 1] == forest_tile:
            score += 1

    return score


def score_greenbough(board):
    arr = np.array(board)
    forest_val = TILES_DICT["forest"].val

    rows_with_forest = np.count_nonzero(np.any(arr == forest_val, axis=1))
    cols_with_forest = np.count_nonzero(np.any(arr == forest_val, axis=0))

    return rows_with_forest + cols_with_forest


def score_treetower(board):
    rows, cols = len(board), len(board[0])
    forest_val = TILES_DICT["forest"].val
    empty_val = TILES_DICT["empty"].val
    playable_val = TILES_DICT["playable"].val
    score = 0

    for i in range(rows):
        for j in range(cols):
            if board[i][j] == forest_val:
                surrounded = True
                for di, dj in [(0, 1), (0, -1), (1, 0), (-1, 0)]:
                    ni, nj = i + di, j + dj
                    if 0 <= ni < rows and 0 <= nj < cols:
                        if board[ni][nj] in (empty_val, playable_val):
                            surrounded = False
                            break
                if surrounded:
                    score += 1

    return score


def score_stonevale(board):
    forest_val = TILES_DICT["forest"].val
    mountain_val = TILES_DICT["mountain"].val
    visited = np.array(board) != forest_val
    scoring_mountains = set()

    for i in range(len(board)):
        for j in range(len(board[0])):
            if not visited[i][j]:
                cluster = []
                _dfs(i, j, cluster, visited)
                adjacent_mountains = set()

                for ci, cj in cluster:
                    for di, dj in [(0, 1), (0, -1), (1, 0), (-1, 0)]:
                        ni, nj = ci + di, cj + dj
                        if 0 <= ni < len(board) and 0 <= nj < len(board[0]):
                            if board[ni][nj] == mountain_val:
                                adjacent_mountains.add((ni, nj))

                if len(adjacent_mountains) >= 2:
                    scoring_mountains.update(adjacent_mountains)

    return len(scoring_mountains) * 3


def score_greengold(board):
    village_val = TILES_DICT["village"].val
    empty_val = TILES_DICT["empty"].val
    playable_val = TILES_DICT["playable"].val
    score = 0

    for cluster in _get_village_clusters(board):
        adjacent_types = set()
        for i, j in cluster:
            for di, dj in [(0, 1), (0, -1), (1, 0), (-1, 0)]:
                ni, nj = i + di, j + dj
                if 0 <= ni < len(board) and 0 <= nj < len(board[0]):
                    terrain = board[ni][nj]
                    if terrain not in (empty_val, playable_val, village_val):
                        adjacent_types.add(terrain)
        if len(adjacent_types) >= 3:
            score += 3

    return score


def _get_village_clusters(board):
    village_val = TILES_DICT["village"].val
    visited = np.array(board) != village_val
    clusters = []

    for i in range(len(board)):
        for j in range(len(board[0])):
            if not visited[i][j]:
                cluster = []
                _dfs(i, j, cluster, visited)
                if cluster:
                    clusters.append(cluster)

    return clusters


def score_shieldgate(board):
    clusters = _get_village_clusters(board)

    if len(clusters) < 2:
        return 0

    clusters.sort(key=len, reverse=True)
    second_largest = clusters[1]

    return len(second_largest) * 2


def score_greatcity(board):
    clusters = _get_village_clusters(board)

    if not clusters:
        return 0

    rows, cols = len(board), len(board[0])
    mountain_val = TILES_DICT["mountain"].val

    def is_adjacent_to_mountain(cluster):
        for i, j in cluster:
            for di, dj in [(0, 1), (0, -1), (1, 0), (-1, 0)]:
                ni, nj = i + di, j + dj
                if 0 <= ni < rows and 0 <= nj < cols and board[ni][nj] == mountain_val:
                    return True
        return False

    valid_clusters = [cluster for cluster in clusters if not is_adjacent_to_mountain(cluster)]
    if not valid_clusters:
        return 0

    return len(max(valid_clusters, key=len))


def score_goldengranary(board, ruins_map=None):
    rows, cols = len(board), len(board[0])
    water_val = TILES_DICT["water"].val
    farm_val = TILES_DICT["farm"].val
    score = 0

    if ruins_map is not None:
        ruins_set = set()
        for i in range(len(ruins_map)):
            for j in range(len(ruins_map[0])):
                if ruins_map[i][j]:
                    ruins_set.add((i, j))
    else:
        ruins_set = set(RUINS)

    for i in range(rows):
        for j in range(cols):
            tile = board[i][j]
            if tile == farm_val and (i, j) in ruins_set:
                score += 3
            elif tile == water_val:
                for di, dj in [(0, 1), (0, -1), (1, 0), (-1, 0)]:
                    ni, nj = i + di, j + dj
                    if (ni, nj) in ruins_set:
                        score += 1
                        break

    return score


def score_shoresideexpanse(board):
    rows, cols = len(board), len(board[0])
    farm_val = TILES_DICT["farm"].val
    water_val = TILES_DICT["water"].val
    score = 0

    def get_clusters(board, tile_val):
        visited = np.array(board) != tile_val
        clusters = []
        for i in range(len(board)):
            for j in range(len(board[0])):
                if not visited[i][j]:
                    cluster = []
                    _dfs(i, j, cluster, visited)
                    if cluster:
                        clusters.append(cluster)
        return clusters

    def cluster_not_adjacent_to(cluster, forbidden_val, check_edge=True):
        for i, j in cluster:
            if check_edge and (i == 0 or i == rows - 1 or j == 0 or j == cols - 1):
                return False
            for di, dj in [(0, 1), (0, -1), (1, 0), (-1, 0)]:
                ni, nj = i + di, j + dj
                if 0 <= ni < rows and 0 <= nj < cols:
                    if board[ni][nj] == forbidden_val:
                        return False
        return True

    farm_clusters = get_clusters(board, farm_val)
    for cluster in farm_clusters:
        if cluster_not_adjacent_to(cluster, water_val, check_edge=True):
            score += 3

    water_clusters = get_clusters(board, water_val)
    for cluster in water_clusters:
        if cluster_not_adjacent_to(cluster, farm_val, check_edge=True):
            score += 3

    return score


def score_magesvalley(board):
    rows, cols = len(board), len(board[0])
    water_val = TILES_DICT["water"].val
    farm_val = TILES_DICT["farm"].val
    mountain_val = TILES_DICT["mountain"].val
    score = 0

    for i in range(rows):
        for j in range(cols):
            tile = board[i][j]
            if tile in (water_val, farm_val):
                for di, dj in [(0, 1), (0, -1), (1, 0), (-1, 0)]:
                    ni, nj = i + di, j + dj
                    if 0 <= ni < rows and 0 <= nj < cols:
                        if board[ni][nj] == mountain_val:
                            if tile == water_val:
                                score += 2
                            else:
                                score += 1
                            break

    return score


def score_thecauldrons(board):
    empty_val = TILES_DICT["empty"].val
    playable_val = TILES_DICT["playable"].val
    score = 0

    for i in range(len(board)):
        for j in range(len(board[0])):
            if board[i][j] == playable_val:
                surrounded = True
                for di, dj in [(0, 1), (0, -1), (1, 0), (-1, 0)]:
                    ni, nj = i + di, j + dj
                    if 0 <= ni < len(board) and 0 <= nj < len(board[0]):
                        if board[ni][nj] in (empty_val, playable_val):
                            surrounded = False
                            break
                if surrounded:
                    score += 1

    return score


def score_thebrokenroad(board):
    empty_val = TILES_DICT["empty"].val
    playable_val = TILES_DICT["playable"].val
    score = 0

    def is_filled(i, j):
        return board[i][j] not in (empty_val, playable_val)

    start_points = [(row, 0) for row in range(len(board))]
    start_points.extend((len(board) - 1, col) for col in range(1, len(board[0])))

    for start_row, start_col in start_points:
        i, j = start_row, start_col
        complete = True
        diagonal_length = 0
        while 0 <= i < len(board) and j < len(board[0]):
            if not is_filled(i, j):
                complete = False
                break
            diagonal_length += 1
            i -= 1
            j += 1
        if complete and diagonal_length > 1:
            score += 3

    return score


def score_lostbarony(board):
    empty_val = TILES_DICT["empty"].val
    playable_val = TILES_DICT["playable"].val
    max_square_size = 0

    for size in range(1, min(len(board), len(board[0])) + 1):
        found_square = False
        for i in range(len(board) - size + 1):
            for j in range(len(board[0]) - size + 1):
                complete = True
                for di in range(size):
                    for dj in range(size):
                        if board[i + di][j + dj] in (empty_val, playable_val):
                            complete = False
                            break
                    if not complete:
                        break
                if complete:
                    max_square_size = size
                    found_square = True
        if not found_square and size > max_square_size + 1:
            break

    return max_square_size * 3
