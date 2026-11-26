'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { socketService } from '../services/socket.service';
import {
  GameDTO,
  BoardOrientation,
  MultiplayerGameStatePayload,
  MultiplayerMoveAcceptedPayload,
  MultiplayerGameEndedPayload,
  MultiplayerClockState,
} from '../types/chess.types';

export type SocketConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export interface UseMultiplayerGameProps {
  gameId: string;
  userId: string;
  enabled?: boolean;
  initialGame?: GameDTO | null;
  onGameEnded?: (payload: MultiplayerGameEndedPayload) => void;
  onRematchCreated?: (newGameId: string) => void;
}

export function useMultiplayerGame({
  gameId,
  userId,
  enabled = true,
  initialGame,
  onGameEnded,
  onRematchCreated,
}: UseMultiplayerGameProps) {
  const [connectionState, setConnectionState] = useState<SocketConnectionState>('connecting');
  const [game, setGame] = useState<GameDTO | null>(initialGame || null);
  const [playerColor, setPlayerColor] = useState<BoardOrientation>('white');
  const [opponentDisconnected, setOpponentDisconnected] = useState(false);
  const [opponentJustReconnected, setOpponentJustReconnected] = useState(false);
  const [graceSecondsLeft, setGraceSecondsLeft] = useState(30);
  const [moveError, setMoveError] = useState<string | null>(null);

  // Clocks in milliseconds
  const [whiteClock, setWhiteClock] = useState<number>(initialGame?.whiteTimeRemainingMs ?? 600000);
  const [blackClock, setBlackClock] = useState<number>(initialGame?.blackTimeRemainingMs ?? 600000);
  const [activePlayer, setActivePlayer] = useState<'white' | 'black'>('white');

  // Rematch state
  const [rematchOfferReceived, setRematchOfferReceived] = useState(false);
  const [rematchOfferSent, setRematchOfferSent] = useState(false);

  const graceTimerRef = useRef<NodeJS.Timeout | null>(null);
  const reconnectedBannerTimerRef = useRef<NodeJS.Timeout | null>(null);
  const onGameEndedRef = useRef(onGameEnded);
  const onRematchCreatedRef = useRef(onRematchCreated);

  useEffect(() => {
    onGameEndedRef.current = onGameEnded;
    onRematchCreatedRef.current = onRematchCreated;
  }, [onGameEnded, onRematchCreated]);

  // Keep game initialized when initialGame loads from REST
  useEffect(() => {
    if (initialGame) {
      setGame((prev) => prev || initialGame);
      if (initialGame.whiteTimeRemainingMs !== undefined) {
        setWhiteClock(initialGame.whiteTimeRemainingMs);
      }
      if (initialGame.blackTimeRemainingMs !== undefined) {
        setBlackClock(initialGame.blackTimeRemainingMs);
      }
    }
  }, [initialGame]);

  // Local visual clock tick between server syncs
  useEffect(() => {
    if (!enabled || game?.result !== 'IN_PROGRESS' || connectionState !== 'connected') {
      return;
    }

    const interval = setInterval(() => {
      if (activePlayer === 'white') {
        setWhiteClock((prev) => Math.max(0, prev - 1000));
      } else {
        setBlackClock((prev) => Math.max(0, prev - 1000));
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [enabled, activePlayer, game?.result, connectionState]);

  const startGraceCountdown = useCallback((initialSeconds: number) => {
    setGraceSecondsLeft(initialSeconds);
    if (graceTimerRef.current) clearInterval(graceTimerRef.current);
    graceTimerRef.current = setInterval(() => {
      setGraceSecondsLeft((prev) => {
        if (prev <= 1) {
          if (graceTimerRef.current) {
            clearInterval(graceTimerRef.current);
            graceTimerRef.current = null;
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, []);

  // Connect socket and register listeners only for active multiplayer matches
  useEffect(() => {
    if (!enabled || !gameId || !userId) return;

    const socket = socketService.connect();

    const handleConnect = () => {
      setConnectionState('connected');
      socketService.joinGame(gameId);
    };

    const handleReconnect = () => {
      setConnectionState('connected');
      socketService.resyncGame(gameId);
    };

    const handleDisconnect = () => {
      setConnectionState('disconnected');
    };

    const handleReconnectAttempt = () => {
      setConnectionState('reconnecting');
    };

    const handleGameState = (state: MultiplayerGameStatePayload) => {
      if (state.gameId !== gameId) return;

      setPlayerColor(state.playerColor);
      setWhiteClock(state.whiteClock);
      setBlackClock(state.blackClock);
      setActivePlayer(state.activePlayer);
      setMoveError(null);

      if (state.opponentDisconnected) {
        setOpponentDisconnected(true);
        startGraceCountdown(state.graceSecondsRemaining ?? 30);
      } else {
        setOpponentDisconnected(false);
        if (graceTimerRef.current) {
          clearInterval(graceTimerRef.current);
          graceTimerRef.current = null;
        }
      }

      setGame((prev) => {
        const base: GameDTO = prev || {
          _id: state.gameId,
          whitePlayerId: { _id: state.whitePlayer.id, username: state.whitePlayer.username },
          blackPlayerId: { _id: state.blackPlayer.id, username: state.blackPlayer.username },
          whiteIsAI: false,
          blackIsAI: false,
          aiLevel: null,
          gameMode: 'MULTIPLAYER',
          initialFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
          currentFen: state.currentFen,
          moves: state.moves,
          pgn: state.pgn,
          result: state.status as GameDTO['result'],
          terminationReason: state.terminationReason ?? null,
          whiteTimeRemainingMs: state.whiteClock,
          blackTimeRemainingMs: state.blackClock,
          startedAt: new Date().toISOString(),
          completedAt: null,
          createdAt: new Date().toISOString(),
        };

        return {
          ...base,
          whitePlayerId: { _id: state.whitePlayer.id, username: state.whitePlayer.username },
          blackPlayerId: { _id: state.blackPlayer.id, username: state.blackPlayer.username },
          currentFen: state.currentFen,
          moves: state.moves,
          pgn: state.pgn,
          result: state.status as GameDTO['result'],
          terminationReason: state.terminationReason ?? base.terminationReason,
          whiteTimeRemainingMs: state.whiteClock,
          blackTimeRemainingMs: state.blackClock,
        };
      });

      if (state.status !== 'IN_PROGRESS' && onGameEndedRef.current) {
        onGameEndedRef.current({
          gameId: state.gameId,
          result: state.status as 'WHITE_WON' | 'BLACK_WON' | 'DRAW',
          terminationReason: state.terminationReason || 'CHECKMATE',
          winner:
            state.status === 'WHITE_WON'
              ? 'white'
              : state.status === 'BLACK_WON'
              ? 'black'
              : 'draw',
          winnerId: null,
          whiteClock: state.whiteClock,
          blackClock: state.blackClock,
        });
      }
    };

    const handleMoveAccepted = (payload: MultiplayerMoveAcceptedPayload) => {
      if (payload.gameId !== gameId) return;

      setMoveError(null);
      setWhiteClock(payload.whiteClock);
      setBlackClock(payload.blackClock);
      setActivePlayer(payload.activePlayer);

      setGame((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          currentFen: payload.fen,
          pgn: payload.pgn,
          result: payload.status as GameDTO['result'],
          moves: [
            ...prev.moves,
            {
              moveNumber: prev.moves.length + 1,
              from: payload.move.from,
              to: payload.move.to,
              piece: payload.move.piece,
              san: payload.move.san,
              promotion: payload.move.promotion,
            },
          ],
        };
      });
    };

    const handleMoveRejected = (data: { reason: string }) => {
      setMoveError(data.reason || 'Move was rejected by the server');
    };

    const handleGameError = (data: { message?: string }) => {
      if (data?.message) {
        setMoveError(data.message);
      }
    };

    const handleClock = (data: MultiplayerClockState) => {
      setWhiteClock(data.whiteClock);
      setBlackClock(data.blackClock);
      setActivePlayer(data.activePlayer);
    };

    const handleGameEnded = (payload: MultiplayerGameEndedPayload) => {
      if (payload.gameId !== gameId) return;

      if (payload.whiteClock !== undefined) setWhiteClock(payload.whiteClock);
      if (payload.blackClock !== undefined) setBlackClock(payload.blackClock);
      setOpponentDisconnected(false);
      if (graceTimerRef.current) {
        clearInterval(graceTimerRef.current);
        graceTimerRef.current = null;
      }

      setGame((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          result: payload.result,
          terminationReason: payload.terminationReason,
          completedAt: new Date().toISOString(),
        };
      });

      if (onGameEndedRef.current) {
        onGameEndedRef.current(payload);
      }
    };

    const handleOpponentDisconnected = (data: {
      disconnectedUserId: string;
      gracePeriodSeconds: number;
    }) => {
      if (data.disconnectedUserId !== userId) {
        setOpponentDisconnected(true);
        setOpponentJustReconnected(false);
        startGraceCountdown(data.gracePeriodSeconds || 30);
      }
    };

    const handleReconnected = (data?: { userId?: string }) => {
      setOpponentDisconnected(false);
      if (graceTimerRef.current) {
        clearInterval(graceTimerRef.current);
        graceTimerRef.current = null;
      }

      if (!data?.userId || data.userId !== userId) {
        setOpponentJustReconnected(true);
        if (reconnectedBannerTimerRef.current) {
          clearTimeout(reconnectedBannerTimerRef.current);
        }
        reconnectedBannerTimerRef.current = setTimeout(() => {
          setOpponentJustReconnected(false);
        }, 4000);
      }
    };

    const handleRematchRequested = () => {
      setRematchOfferReceived(true);
    };

    const handleRematchCreated = (data: { newGameId: string }) => {
      if (onRematchCreatedRef.current) {
        onRematchCreatedRef.current(data.newGameId);
      }
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.io.on('reconnect_attempt', handleReconnectAttempt);
    socket.io.on('reconnect', handleReconnect);
    socket.on('game:state', handleGameState);
    socket.on('game:resync', handleGameState);
    socket.on('game:moveAccepted', handleMoveAccepted);
    socket.on('game:moveRejected', handleMoveRejected);
    socket.on('game:error', handleGameError);
    socket.on('game:clock', handleClock);
    socket.on('game:ended', handleGameEnded);
    socket.on('game:opponentDisconnected', handleOpponentDisconnected);
    socket.on('game:reconnected', handleReconnected);
    socket.on('rematch:requested', handleRematchRequested);
    socket.on('rematch:created', handleRematchCreated);

    if (socket.connected) {
      handleConnect();
    }

    return () => {
      if (graceTimerRef.current) {
        clearInterval(graceTimerRef.current);
        graceTimerRef.current = null;
      }
      if (reconnectedBannerTimerRef.current) {
        clearTimeout(reconnectedBannerTimerRef.current);
        reconnectedBannerTimerRef.current = null;
      }
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.io.off('reconnect_attempt', handleReconnectAttempt);
      socket.io.off('reconnect', handleReconnect);
      socket.off('game:state', handleGameState);
      socket.off('game:resync', handleGameState);
      socket.off('game:moveAccepted', handleMoveAccepted);
      socket.off('game:moveRejected', handleMoveRejected);
      socket.off('game:error', handleGameError);
      socket.off('game:clock', handleClock);
      socket.off('game:ended', handleGameEnded);
      socket.off('game:opponentDisconnected', handleOpponentDisconnected);
      socket.off('game:reconnected', handleReconnected);
      socket.off('rematch:requested', handleRematchRequested);
      socket.off('rematch:created', handleRematchCreated);
    };
  }, [enabled, gameId, userId, startGraceCountdown]);

  const sendMove = useCallback(
    (move: { from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' }) => {
      setMoveError(null);
      socketService.sendMove(gameId, move);
    },
    [gameId]
  );

  const resign = useCallback(() => {
    socketService.resign(gameId);
  }, [gameId]);

  const requestRematch = useCallback(() => {
    setRematchOfferSent(true);
    socketService.requestRematch(gameId);
  }, [gameId]);

  const acceptRematch = useCallback(() => {
    socketService.acceptRematch(gameId);
  }, [gameId]);

  const resync = useCallback(() => {
    socketService.resyncGame(gameId);
  }, [gameId]);

  return {
    game,
    setGame,
    playerColor,
    connectionState,
    whiteClock,
    blackClock,
    activePlayer,
    opponentDisconnected,
    opponentJustReconnected,
    graceSecondsLeft,
    moveError,
    rematchOfferReceived,
    rematchOfferSent,
    sendMove,
    resign,
    requestRematch,
    acceptRematch,
    resync,
  };
}
