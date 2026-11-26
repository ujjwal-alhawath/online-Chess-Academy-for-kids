'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { socketService } from '../services/socket.service';
import { MatchmakingOpponent, BoardOrientation } from '../types/chess.types';

export type MatchmakingStatus = 'IDLE' | 'SEARCHING' | 'MATCHED' | 'ERROR';

export interface MatchmakingMatch {
  gameId: string;
  playerColor: BoardOrientation;
  opponent: MatchmakingOpponent;
}

export function useMatchmaking(userRating: number = 500) {
  const router = useRouter();
  const [status, setStatus] = useState<MatchmakingStatus>('IDLE');
  const [searchSeconds, setSearchSeconds] = useState(0);
  const [matchedData, setMatchedData] = useState<MatchmakingMatch | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const navTimerRef = useRef<NodeJS.Timeout | null>(null);
  const statusRef = useRef<MatchmakingStatus>('IDLE');

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  // Search timer
  useEffect(() => {
    if (status === 'SEARCHING') {
      setSearchSeconds(0);
      timerRef.current = setInterval(() => {
        setSearchSeconds((prev) => prev + 1);
      }, 1000);
    } else if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [status]);

  // Socket event listeners
  useEffect(() => {
    const socket = socketService.connect();

    const handleQueueJoined = () => {
      setStatus('SEARCHING');
      setErrorMessage(null);
    };

    const handleQueueLeft = () => {
      setStatus('IDLE');
    };

    const handleMatchFound = (data: MatchmakingMatch) => {
      setStatus('MATCHED');
      setMatchedData(data);

      if (navTimerRef.current) clearTimeout(navTimerRef.current);
      navTimerRef.current = setTimeout(() => {
        router.push(`/play/${data.gameId}`);
      }, 900);
    };

    const handleError = (data: { message?: string }) => {
      setStatus('ERROR');
      setErrorMessage(data?.message || 'Matchmaking error occurred');
    };

    const handleConnectError = (err: Error) => {
      setStatus('ERROR');
      setErrorMessage(err.message || 'Could not connect to matchmaking server');
    };

    socket.on('queue:joined', handleQueueJoined);
    socket.on('queue:left', handleQueueLeft);
    socket.on('matchmaking:found', handleMatchFound);
    socket.on('game:error', handleError);
    socket.on('connect_error', handleConnectError);

    return () => {
      if (statusRef.current === 'SEARCHING') {
        socketService.leaveQueue();
      }
      if (navTimerRef.current) {
        clearTimeout(navTimerRef.current);
        navTimerRef.current = null;
      }
      socket.off('queue:joined', handleQueueJoined);
      socket.off('queue:left', handleQueueLeft);
      socket.off('matchmaking:found', handleMatchFound);
      socket.off('game:error', handleError);
      socket.off('connect_error', handleConnectError);
    };
  }, [router]);

  const startMatchmaking = useCallback(() => {
    setErrorMessage(null);
    setStatus('SEARCHING');
    socketService.joinQueue();
  }, []);

  const cancelMatchmaking = useCallback(() => {
    socketService.leaveQueue();
    setStatus('IDLE');
  }, []);

  const minRating = Math.max(100, userRating - 200);
  const maxRating = userRating + 200;

  return {
    status,
    searchSeconds,
    matchedData,
    errorMessage,
    ratingRange: { min: minRating, max: maxRating },
    startMatchmaking,
    cancelMatchmaking,
  };
}
